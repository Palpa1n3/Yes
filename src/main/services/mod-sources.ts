/** Mod sources (Stage H1): browse Nexus Mods (public GraphQL, no key), Modrinth (open API) and
 *  the Steam Workshop (details of items Steam has installed; searching opens Steam). Read-only:
 *  nothing is downloaded here. Answers are cached, requests to each site are spaced out, and all
 *  text is cleaned to plain text before it leaves main. */
import { join } from 'node:path';
import {
  IMAGE_HOSTS,
  isMinecraft,
  nexusFileKind,
  oneLine,
  PAGE_SIZE,
  pageUrl,
  plainText,
  workshopInstalled,
  type BrowseGame,
  type BrowseResult,
  type BrowseSort,
  type GameSource,
  type ModCard,
  type ModDetails,
  type ModSourceId,
} from '@shared/mod-sources';
import type { LibraryGame } from '@shared/game-library';
import type { ModUpdate } from '@shared/mod-install';

const NEXUS = 'https://api.nexusmods.com/v2/graphql';
const MODRINTH = 'https://api.modrinth.com/v2';
const STEAM_DETAILS =
  'https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/';

export interface ModSourcesDeps {
  fetch: typeof fetch;
  version: string;
  /** Installed games (from the game library). */
  games(): LibraryGame[];
  /** Steam library folders' steamapps\workshop folders, for installed Workshop items. */
  readText(path: string): string | null;
  now?(): number;
}

const CACHE_MS = 5 * 60_000;
const GAP_MS = 250;

export class ModSources {
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  /** Pictures, kept apart so big ones don't push out search results. */
  private readonly images = new Map<string, string | null>();
  private readonly last = new Map<string, number>();
  private readonly nexusGames = new Map<string, { domain: string; id: number } | null>();
  private readonly now: () => number;

  constructor(private readonly d: ModSourcesDeps) {
    this.now = d.now ?? Date.now;
  }

  private async cached<T>(key: string, make: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < CACHE_MS) return hit.value as T;
    const value = await make();
    this.cache.set(key, { at: this.now(), value });
    if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value as string);
    return value;
  }

  /** Spaces out requests to one site (be a good guest; avoid 429s). */
  private async pace(site: string): Promise<void> {
    const wait = (this.last.get(site) ?? 0) + GAP_MS - this.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last.set(site, this.now());
  }

  private async json(site: string, url: string, init: RequestInit = {}): Promise<unknown> {
    await this.pace(site);
    const r = await this.d.fetch(url, {
      ...init,
      headers: {
        'User-Agent': `Alton-desktop-assistant/${this.d.version}`,
        ...(site === 'nexus'
          ? { 'Application-Name': 'Alton', 'Application-Version': this.d.version }
          : {}),
        ...(init.body && typeof init.body === 'string' && site !== 'workshop'
          ? { 'content-type': 'application/json' }
          : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(20_000),
    });
    if (r.status === 429)
      throw new Error(
        `${site === 'nexus' ? 'Nexus Mods' : site === 'modrinth' ? 'Modrinth' : 'Steam'} asked Alton to slow down. Try again in a minute.`,
      );
    if (!r.ok)
      throw new Error(
        `${site === 'nexus' ? 'Nexus Mods' : site === 'modrinth' ? 'Modrinth' : 'Steam'} said ${r.status}.`,
      );
    return r.json();
  }

  private async gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const j = (await this.json('nexus', NEXUS, {
      method: 'POST',
      body: JSON.stringify({ query, variables }),
    })) as {
      data?: T;
      errors?: Array<{ message?: string }>;
    };
    if (!j?.data)
      throw new Error(
        j?.errors?.[0]?.message ? 'Nexus Mods couldn’t answer that.' : 'No answer from Nexus Mods.',
      );
    return j.data;
  }

  /** The game on Nexus with exactly this name (cached), or null. */
  async nexusGame(name: string): Promise<{ domain: string; id: number } | null> {
    const k = name.toLowerCase().replace(/[™®©]/g, '').trim();
    if (this.nexusGames.has(k)) return this.nexusGames.get(k) ?? null;
    try {
      const d = await this.gql<{
        games?: { nodes?: Array<{ id?: number; domainName?: string; name?: string }> };
      }>(
        'query G($n: String!) { games(filter: { name: { value: $n, op: EQUALS } }, count: 3) { nodes { id domainName name } } }',
        { n: name.replace(/[™®©]/g, '').trim() },
      );
      const g = d.games?.nodes?.find(
        (x) => typeof x.id === 'number' && typeof x.domainName === 'string',
      );
      // "The Elder Scrolls V: Skyrim Special Edition" is "Skyrim Special Edition" on Nexus.
      const after = name.includes(': ') ? name.slice(name.lastIndexOf(': ') + 2) : '';
      if (!g && after.trim().length >= 4) {
        const found = await this.nexusGame(after);
        this.nexusGames.set(k, found);
        return found;
      }
      const found = g ? { domain: String(g.domainName), id: Number(g.id) } : null;
      this.nexusGames.set(k, found);
      return found;
    } catch {
      return null; // not cached: try again next time
    }
  }

  private workshopDirs(game: LibraryGame): string | null {
    if (game.store !== 'steam') return null;
    // <library>\steamapps\common\<game> → <library>\steamapps\workshop
    const m = /^(.*[\\/]steamapps)[\\/]common[\\/]/i.exec(game.dir);
    return m ? join(m[1] ?? '', 'workshop') : null;
  }

  /** Installed games and where each can be browsed. */
  async games(): Promise<BrowseGame[]> {
    const out: BrowseGame[] = [];
    for (const g of this.d.games()) {
      if (g.status !== 'installed') continue;
      const sources: GameSource[] = [];
      if (isMinecraft(g.name))
        sources.push({ source: 'modrinth', ref: 'minecraft', searchable: true });
      else {
        const n = await this.nexusGame(g.name);
        if (n) sources.push({ source: 'nexus', ref: `${n.domain}:${n.id}`, searchable: true });
      }
      const ws = this.workshopDirs(g);
      if (ws && this.d.readText(join(ws, `appworkshop_${g.id}.acf`)) !== null)
        sources.push({ source: 'workshop', ref: g.id, searchable: false });
      if (sources.length) out.push({ key: g.key, name: g.name, sources });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  async search(
    src: GameSource,
    text: string,
    sort: BrowseSort,
    page: number,
    gameKey?: string,
  ): Promise<BrowseResult> {
    const q = oneLine(text, 100);
    const p = Math.max(0, Math.min(50, Math.floor(page) || 0));
    if (src.source === 'nexus')
      return this.cached(`n:${src.ref}:${q}:${sort}:${p}`, () =>
        this.nexusSearch(src.ref, q, sort, p),
      );
    if (src.source === 'modrinth')
      return this.cached(`m:${q}:${sort}:${p}`, () => this.modrinthSearch(q, sort, p));
    return this.cached(`w:${src.ref}:${q}`, () => this.workshopList(src.ref, q, gameKey));
  }

  private async nexusSearch(
    ref: string,
    q: string,
    sort: BrowseSort,
    page: number,
  ): Promise<BrowseResult> {
    const [domain = ''] = ref.split(':');
    const order =
      sort === 'updated'
        ? 'updatedAt'
        : sort === 'new'
          ? 'createdAt'
          : q
            ? 'endorsements'
            : 'downloads';
    const d = await this.gql<{
      mods?: { totalCount?: number; nodes?: Array<Record<string, unknown>> };
    }>(
      // nameStemmed/MATCHES is Nexus's word search (name/WILDCARD only matches whole names).
      `query S($d: String!${q ? ', $n: String!' : ''}, $o: Int!) { mods(filter: { gameDomainName: [{ value: $d }]${q ? ', nameStemmed: [{ value: $n, op: MATCHES }]' : ''} }, sort: [{ ${order}: { direction: DESC } }], count: ${PAGE_SIZE}, offset: $o) { totalCount nodes { modId name summary author version downloads endorsements thumbnailUrl updatedAt } } }`,
      { d: domain, ...(q ? { n: q } : {}), o: page * PAGE_SIZE },
    );
    const cards = (d.mods?.nodes ?? []).flatMap((n): ModCard[] =>
      typeof n.modId === 'number'
        ? [
            {
              source: 'nexus',
              id: String(n.modId),
              name: oneLine(n.name, 120),
              summary: oneLine(n.summary, 300),
              author: oneLine(n.author, 80),
              version: oneLine(n.version, 30),
              downloads: Number(n.downloads) || 0,
              likes: Number(n.endorsements) || 0,
              ...(typeof n.thumbnailUrl === 'string' && IMAGE_HOSTS.test(n.thumbnailUrl)
                ? { image: n.thumbnailUrl }
                : {}),
              ...(n.updatedAt ? { updatedAt: Date.parse(String(n.updatedAt)) || undefined } : {}),
              url: pageUrl.nexus(domain, String(n.modId)),
            },
          ]
        : [],
    );
    return { cards, total: Number(d.mods?.totalCount) || cards.length };
  }

  private async modrinthSearch(q: string, sort: BrowseSort, page: number): Promise<BrowseResult> {
    const index =
      sort === 'updated' ? 'updated' : sort === 'new' ? 'newest' : q ? 'relevance' : 'downloads';
    const facets = encodeURIComponent(JSON.stringify([['project_type:mod']]));
    const j = (await this.json(
      'modrinth',
      `${MODRINTH}/search?query=${encodeURIComponent(q)}&index=${index}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}&facets=${facets}`,
    )) as { hits?: Array<Record<string, unknown>>; total_hits?: number };
    const cards = (j.hits ?? []).flatMap((h): ModCard[] =>
      typeof h.project_id === 'string'
        ? [
            {
              source: 'modrinth',
              id: h.project_id,
              name: oneLine(h.title, 120),
              summary: oneLine(h.description, 300),
              author: oneLine(h.author, 80),
              downloads: Number(h.downloads) || 0,
              likes: Number(h.follows) || 0,
              ...(typeof h.icon_url === 'string' && IMAGE_HOSTS.test(h.icon_url)
                ? { image: h.icon_url }
                : {}),
              ...(h.date_modified
                ? { updatedAt: Date.parse(String(h.date_modified)) || undefined }
                : {}),
              url: pageUrl.modrinth(String(h.slug ?? h.project_id)),
            },
          ]
        : [],
    );
    return { cards, total: Number(j.total_hits) || cards.length };
  }

  private installedWorkshop(appId: string, gameKey?: string) {
    const g =
      this.d.games().find((x) => x.key === gameKey) ??
      this.d.games().find((x) => x.store === 'steam' && x.id === appId);
    const ws = g ? this.workshopDirs(g) : null;
    const text = ws ? this.d.readText(join(ws, `appworkshop_${appId}.acf`)) : null;
    return text ? workshopInstalled(text) : [];
  }

  private async workshopDetails(ids: string[]): Promise<Array<Record<string, unknown>>> {
    if (!ids.length) return [];
    const body = new URLSearchParams({ itemcount: String(ids.length) });
    ids.forEach((id, i) => body.set(`publishedfileids[${i}]`, id));
    const j = (await this.json('workshop', STEAM_DETAILS, {
      method: 'POST',
      body: body.toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    })) as { response?: { publishedfiledetails?: Array<Record<string, unknown>> } };
    return (j.response?.publishedfiledetails ?? []).filter((f) => Number(f.result) === 1);
  }

  private workshopCard(f: Record<string, unknown>, installed: boolean): ModCard {
    const id = String(f.publishedfileid);
    return {
      source: 'workshop',
      id,
      name: oneLine(f.title, 120) || `Item ${id}`,
      summary: oneLine(f.description, 300),
      author: '',
      likes: Number(f.subscriptions) || 0,
      ...(typeof f.preview_url === 'string' && IMAGE_HOSTS.test(f.preview_url)
        ? { image: f.preview_url }
        : {}),
      ...(f.time_updated ? { updatedAt: Number(f.time_updated) * 1000 } : {}),
      url: pageUrl.workshop(id),
      installed,
    };
  }

  /** The Workshop: what Steam has installed for this game (searching happens in Steam). */
  private async workshopList(appId: string, q: string, gameKey?: string): Promise<BrowseResult> {
    const items = this.installedWorkshop(appId, gameKey).slice(0, 100);
    const details = [];
    for (let i = 0; i < items.length; i += 50)
      details.push(...(await this.workshopDetails(items.slice(i, i + 50).map((x) => x.id))));
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const cards = details
      .map((f) => this.workshopCard(f, true))
      .filter((c) => words.every((w) => `${c.name} ${c.summary}`.toLowerCase().includes(w)));
    return {
      cards,
      total: cards.length,
      note: 'These are the Workshop items Steam has installed for this game. To find more, search the Workshop in Steam (Steam does the downloading).',
      openUrl: pageUrl.workshopSearch(appId, q),
    };
  }

  async details(source: ModSourceId, ref: string, id: string): Promise<ModDetails> {
    const safeId = id.replace(/[^\w.-]/g, '').slice(0, 40);
    if (!safeId) throw new Error('No mod given.');
    return this.cached(`d:${source}:${ref}:${safeId}`, () =>
      source === 'nexus'
        ? this.nexusDetails(ref, safeId)
        : source === 'modrinth'
          ? this.modrinthDetails(safeId)
          : this.workshopItem(ref, safeId),
    );
  }

  private async nexusDetails(ref: string, modId: string): Promise<ModDetails> {
    const [domain = '', gid = '0'] = ref.split(':');
    const gameId = Number(gid);
    const n = Number(modId);
    if (!gameId || !n) throw new Error('That isn’t a Nexus mod.');
    const d = await this.gql<{
      mod?: Record<string, unknown> & {
        modRequirements?: {
          nexusRequirements?: {
            nodes?: Array<{
              modName?: string;
              url?: string;
              modId?: number | string;
              gameId?: number | string;
            }>;
          };
        };
        modCategory?: { name?: string };
      };
      modFiles?: Array<Record<string, unknown>>;
    }>(
      `query D($g: ID!, $m: ID!, $gi: ID!, $mi: ID!) { mod(gameId: $g, modId: $m) { modId name summary description author version downloads endorsements pictureUrl updatedAt modCategory { name } modRequirements { nexusRequirements { nodes { modId modName url gameId } } } } modFiles(gameId: $gi, modId: $mi) { fileId name version size sizeInBytes date category description } }`,
      { g: String(gameId), m: String(n), gi: gameId, mi: n },
    );
    const m = d.mod;
    if (!m)
      throw new Error('Nexus Mods doesn’t have that mod (it may have been hidden or removed).');
    const files = (d.modFiles ?? [])
      .map((f) => ({
        id: String(f.fileId),
        name: oneLine(f.name, 120),
        version: oneLine(f.version, 30),
        sizeMB: toMB(Number(f.sizeInBytes) || Number(f.size) * 1024),
        uploadedAt: Number(f.date) * 1000 || undefined,
        kind: nexusFileKind(f.category),
        note: oneLine(f.description, 200) || undefined,
      }))
      .sort(
        (a, b) =>
          KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
          (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0),
      )
      .slice(0, 30);
    return {
      source: 'nexus',
      id: modId,
      name: oneLine(m.name, 120),
      summary: oneLine(m.summary, 300),
      author: oneLine(m.author, 80),
      version: oneLine(m.version, 30),
      downloads: Number(m.downloads) || 0,
      likes: Number(m.endorsements) || 0,
      ...(typeof m.pictureUrl === 'string' && IMAGE_HOSTS.test(m.pictureUrl)
        ? { image: m.pictureUrl }
        : {}),
      ...(m.updatedAt ? { updatedAt: Date.parse(String(m.updatedAt)) || undefined } : {}),
      url: pageUrl.nexus(domain, modId),
      description: plainText(m.description),
      files: files.map(
        (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as typeof f,
      ),
      requires: (m.modRequirements?.nexusRequirements?.nodes ?? []).slice(0, 30).map((r) => ({
        name: oneLine(r.modName, 120) || `Mod ${r.modId ?? ''}`,
        ...(/^\d+$/.test(String(r.modId ?? '')) && String(r.gameId ?? gid) === gid
          ? { id: String(r.modId) }
          : {}),
        ...(typeof r.url === 'string' && /^https:\/\/(www\.)?nexusmods\.com\//.test(r.url)
          ? { url: r.url }
          : // Nexus often leaves url empty: link it ourselves when it's a mod for the same game.
            /^\d+$/.test(String(r.modId ?? '')) && String(r.gameId ?? gid) === gid
            ? { url: pageUrl.nexus(domain, String(r.modId)) }
            : {}),
      })),
      images:
        typeof m.pictureUrl === 'string' && IMAGE_HOSTS.test(m.pictureUrl) ? [m.pictureUrl] : [],
      tags: m.modCategory?.name ? [oneLine(m.modCategory.name, 40)] : [],
    };
  }

  private async modrinthDetails(id: string): Promise<ModDetails> {
    const p = (await this.json(
      'modrinth',
      `${MODRINTH}/project/${encodeURIComponent(id)}`,
    )) as Record<string, unknown>;
    const versions = (await this.json(
      'modrinth',
      `${MODRINTH}/project/${encodeURIComponent(id)}/version`,
    )) as Array<Record<string, unknown>>;
    const depsOf = (type: string): string[] =>
      [
        ...new Set(
          versions
            .slice(0, 1)
            .flatMap((v) => (Array.isArray(v.dependencies) ? v.dependencies : []))
            .filter(
              (x: { dependency_type?: string; project_id?: string }) =>
                x.dependency_type === type && typeof x.project_id === 'string',
            )
            .map((x: { project_id: string }) => x.project_id),
        ),
      ].slice(0, 20);
    const depIds = depsOf('required');
    const badIds = depsOf('incompatible');
    const both = [...depIds, ...badIds];
    const projects = both.length
      ? ((await this.json(
          'modrinth',
          `${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify(both))}`,
        )) as Array<Record<string, unknown>>)
      : [];
    const deps = projects.filter((x) => depIds.includes(String(x.id)));
    const bad = projects.filter((x) => badIds.includes(String(x.id)));
    const ref = (x: Record<string, unknown>) => ({
      name: oneLine(x.title, 120),
      url: pageUrl.modrinth(String(x.slug ?? x.id)),
      id: oneLine(x.id, 40),
    });
    const gallery = Array.isArray(p.gallery) ? (p.gallery as Array<{ url?: string }>) : [];
    return {
      source: 'modrinth',
      id: String(p.id ?? id),
      name: oneLine(p.title, 120),
      summary: oneLine(p.description, 300),
      author: '',
      downloads: Number(p.downloads) || 0,
      likes: Number(p.followers) || 0,
      ...(typeof p.icon_url === 'string' && IMAGE_HOSTS.test(p.icon_url)
        ? { image: p.icon_url }
        : {}),
      ...(p.updated ? { updatedAt: Date.parse(String(p.updated)) || undefined } : {}),
      url: pageUrl.modrinth(String(p.slug ?? id)),
      description: plainText(p.body),
      files: versions.slice(0, 30).map((v) => {
        const file =
          (Array.isArray(v.files) ? (v.files as Array<Record<string, unknown>>) : []).find(
            (f) => f.primary,
          ) ?? (Array.isArray(v.files) ? (v.files[0] as Record<string, unknown>) : undefined);
        return {
          id: String(v.id),
          name: oneLine(file?.filename ?? v.name, 120),
          version: oneLine(v.version_number, 40),
          ...(toMB(Number(file?.size)) ? { sizeMB: toMB(Number(file?.size)) } : {}),
          ...(v.date_published ? { uploadedAt: Date.parse(String(v.date_published)) } : {}),
          kind: v.version_type === 'release' ? ('main' as const) : ('other' as const),
          for: oneLine(
            `${(Array.isArray(v.loaders) ? v.loaders : []).join(', ')} · ${(Array.isArray(v.game_versions) ? v.game_versions.slice(-4) : []).join(', ')}`,
            120,
          ),
          gameVersions: (Array.isArray(v.game_versions) ? v.game_versions : [])
            .slice(-200)
            .map((g) => oneLine(g, 30)),
          loaders: (Array.isArray(v.loaders) ? v.loaders : [])
            .slice(0, 10)
            .map((l) => oneLine(l, 30)),
        };
      }),
      requires: deps.map(ref),
      ...(bad.length ? { incompatible: bad.map(ref) } : {}),
      images: gallery
        .map((g) => g.url)
        .filter((u): u is string => typeof u === 'string' && IMAGE_HOSTS.test(u))
        .slice(0, 6),
      tags: (Array.isArray(p.categories) ? p.categories : [])
        .slice(0, 8)
        .map((c) => oneLine(c, 30)),
    };
  }

  private async workshopItem(appId: string, id: string): Promise<ModDetails> {
    const [f] = await this.workshopDetails([id]);
    if (!f)
      throw new Error('Steam doesn’t have that Workshop item (it may be private or removed).');
    const card = this.workshopCard(
      f,
      this.installedWorkshop(appId).some((x) => x.id === id),
    );
    const size = Number(f.file_size);
    return {
      ...card,
      description: plainText(f.description),
      files: size
        ? [
            {
              id,
              name: card.name,
              version: '',
              sizeMB: toMB(size),
              kind: 'main',
              ...(card.updatedAt ? { uploadedAt: card.updatedAt } : {}),
            },
          ]
        : [],
      requires: [],
      images: card.image ? [card.image] : [],
      tags: (Array.isArray(f.tags) ? (f.tags as Array<{ tag?: string }>) : [])
        .map((t) => oneLine(t.tag, 30))
        .filter(Boolean)
        .slice(0, 8),
    };
  }

  /** A newer file for an installed mod (Stage H3), or null. Nexus: the newest main file, if
   *  it's newer than the one installed. Modrinth: the newest file for the same loader and
   *  Minecraft version. */
  async latestFor(r: {
    modSource: string;
    ref?: string;
    modId: string;
    fileId: string;
    meta?: { loaders: string[]; gameVersions: string[] };
  }): Promise<ModUpdate | null> {
    if (r.modSource === 'nexus' && r.ref) {
      const d = await this.details('nexus', r.ref, r.modId);
      const mine = d.files.find((f) => f.id === r.fileId);
      // Only a main file (or an older main, which Nexus moves to "old") has a main-file update.
      if (mine && mine.kind !== 'main' && mine.kind !== 'old') return null;
      const newest = d.files
        .filter((f) => f.kind === 'main')
        .sort((a, b) => (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0))[0];
      if (!newest || newest.id === r.fileId) return null;
      if (mine && (newest.uploadedAt ?? 0) <= (mine.uploadedAt ?? 0)) return null;
      return { fileId: newest.id, version: newest.version, name: newest.name };
    }
    if (r.modSource === 'modrinth') {
      if (!r.meta?.loaders.length || !r.meta.gameVersions.length) return null;
      const q = `loaders=${encodeURIComponent(JSON.stringify(r.meta.loaders))}&game_versions=${encodeURIComponent(JSON.stringify(r.meta.gameVersions))}`;
      const list = (await this.cached(`u:${r.modId}:${q}`, () =>
        this.json('modrinth', `${MODRINTH}/project/${encodeURIComponent(r.modId)}/version?${q}`),
      )) as Array<Record<string, unknown>>;
      const top = Array.isArray(list) ? list[0] : undefined;
      if (!top || String(top.id) === r.fileId) return null;
      const file = (
        Array.isArray(top.files) ? (top.files as Array<Record<string, unknown>>) : []
      ).find((f) => f.primary);
      return {
        fileId: String(top.id),
        version: oneLine(top.version_number, 40),
        name: oneLine(file?.filename ?? top.name, 120),
      };
    }
    return null;
  }

  /** A mod picture as a data: URL (only from the sources' own image hosts, small images only). */
  async image(url: string): Promise<string | null> {
    if (!IMAGE_HOSTS.test(url)) return null;
    const hit = this.images.get(url);
    if (hit !== undefined) return hit;
    let out: string | null = null;
    try {
      const r = await this.d.fetch(url, { signal: AbortSignal.timeout(15_000) });
      const length = Number(r.headers.get('content-length') ?? 0);
      // Redirects must stay on the picture servers too.
      if (r.ok && length <= MAX_IMAGE && (!r.url || IMAGE_HOSTS.test(r.url))) {
        const buf = Buffer.from(await r.arrayBuffer());
        // The type comes from the picture's own first bytes (Steam often says "octet-stream").
        const type = imageType(buf);
        if (type && buf.length <= MAX_IMAGE) out = `data:${type};base64,${buf.toString('base64')}`;
      }
    } catch {
      out = null;
    }
    this.images.set(url, out);
    if (this.images.size > 120) this.images.delete(this.images.keys().next().value as string);
    return out;
  }
}

const MAX_IMAGE = 600_000;

/** PNG, JPEG, GIF or WebP, by their first bytes; anything else isn't shown. */
export function imageType(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, j) => b[i + j] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

const KIND_ORDER = ['main', 'update', 'optional', 'other', 'old'];

/** Bytes → MB to one decimal place; anything under 0.1 MB shows as 0.1. */
const toMB = (bytes: number): number | undefined =>
  bytes > 0 ? Math.max(0.1, Math.round((bytes / 1024 ** 2) * 10) / 10) : undefined;
