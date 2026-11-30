/** Set up a whole list of RDR2 mods, and keep them up to date (owner's requests).
 *  - Reads the list as people write it (shared/rdr2-install.ts parseModList).
 *  - Finds each mod: a Nexus link or number, a GitHub project (link, or a name Nexus doesn't
 *    have; name matches from GitHub always wait for the owner's pick), or Script Hook's own site.
 *  - Knows what's already installed: what Alton set up (with its Nexus/GitHub version) and, by
 *    name, the script and LML mods already in the game. Those are skipped, or offered as an
 *    update when a newer version is out.
 *  - Gets each one (Premium: by itself; free: opens the page and catches the download), plans
 *    it, and installs everything after ONE yes on screen. The single-mod installer does the
 *    work, so all its safety rules apply. */
import { app } from 'electron';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BatchItem, BatchView, Rdr2Preview, Rdr2Result, Rdr2Status } from '@shared/rdr2';
import {
  aboutRdr2,
  alreadyHave,
  fromNexusMod,
  installOrder,
  isNewer,
  matchScore,
  parseModList,
  pickMatch,
  type ModHit,
  type ModQuery,
} from '@shared/rdr2-install';

export type { BatchItem, BatchView };
import { fileVersion, type Rdr2Installer } from './rdr2-installer';

type Search = (q: { name?: string; id?: number; repo?: string }) => Promise<ModHit[]>;

const GQL = 'https://api.nexusmods.com/v2/graphql';
const FIELDS = 'nodes { modId name summary endorsements author version }';
const SEARCH = `query Search($name: String!) { mods(filter: { gameDomainName: [{ value: "reddeadredemption2" }], name: [{ value: $name, op: WILDCARD }] }, sort: [{ endorsements: { direction: DESC } }], count: 8) { ${FIELDS} } }`;
/** Nexus's own number for RDR2 (needed to look a mod up by its number). */
const RDR2_GAME_ID = 3024;
const BY_ID = `query One($id: ID!) { mod(gameId: ${RDR2_GAME_ID}, modId: $id) { modId name summary endorsements author version } }`;

export class Rdr2Batch {
  private items: BatchItem[] = [];
  private running = false;
  private stop = false;
  private mode: BatchView['mode'] = 'list';
  premium: boolean | null = null;

  constructor(
    private readonly installer: Rdr2Installer,
    private readonly opts: {
      status(): Promise<Rdr2Status>;
      log(line: string): void;
      search?: Search;
      downloads?: string;
    },
  ) {}

  view(): BatchView {
    return { items: this.items, running: this.running, premium: this.premium, mode: this.mode };
  }

  /* ── Finding ── */

  /** Find every mod in the list. Nothing is downloaded yet. */
  async find(text: string): Promise<BatchView> {
    this.clear();
    this.mode = 'list';
    const list = parseModList(text);
    this.items = list.map((q, i) => ({
      key: String(i),
      text: q.text,
      scriptHook: q.scriptHook,
      group: q.group,
      state: q.byHand ? 'by-hand' : q.scriptHook ? 'found' : 'looking',
      match: null,
      others: [],
      ...(q.byHand
        ? {
            link: q.byHand,
            message: `Get it from ${new URL(q.byHand).host} yourself, then use “Install a file”.`,
          }
        : {}),
    }));
    // Nexus allows a few requests at a time; look up in small batches.
    for (let i = 0; i < list.length; i += 6)
      await Promise.all(list.slice(i, i + 6).map((q, k) => this.lookUp(q, this.items[i + k])));
    await this.markOwned();
    this.pickInGroups();
    this.opts.log(`RDR2 list: looked up ${this.items.length} mods`);
    return this.view();
  }

  private async lookUp(q: ModQuery, it: BatchItem | undefined): Promise<void> {
    if (!it || q.byHand || q.scriptHook) return;
    try {
      if (q.modId || q.repo) {
        const hits = await this.search(q.modId ? { id: q.modId } : { repo: q.repo ?? '' });
        it.match = hits[0] ?? null;
        it.state = it.match ? 'found' : 'not-found';
        if (!it.match) it.message = q.repo ? 'No release found on GitHub.' : 'Not found on Nexus.';
        return;
      }
      const p = pickMatch(q.text, await this.search({ name: q.text }));
      if (p.best) {
        it.match = p.best;
        it.others = p.others;
        it.state = p.sure ? 'found' : 'unsure';
        return;
      }
      // Not on Nexus: try GitHub (always the owner's pick, never automatic).
      const gh = await this.search({ name: q.text, repo: '' }).catch(() => []);
      const best = gh[0];
      it.match = best ?? null;
      it.others = gh.slice(1, 4);
      it.state = best ? 'unsure' : 'not-found';
      it.message = best
        ? 'Found on GitHub, not Nexus: check it’s the right one.'
        : 'Not found on Nexus or GitHub.';
    } catch {
      it.state = 'not-found';
      it.message = 'Couldn’t search just now.';
    }
  }

  /** Mark mods the owner already has: skipped, or an update if a newer version is out. */
  private async markOwned(): Promise<void> {
    const records = this.installer.installed();
    const s = await this.opts.status().catch(() => null);
    const names = (s?.mods ?? []).filter((m) => m.kind !== 'core').map((m) => m.name);
    for (const it of this.items) {
      if (!['found', 'unsure'].includes(it.state)) continue;
      if (it.scriptHook || /script ?hook/i.test(it.match?.name ?? '')) {
        if (s?.scriptHook && it.scriptHook) {
          const info = await this.installer.scriptHookInfo().catch(() => null);
          it.have = info?.installed ?? undefined;
          it.latest = info?.latest ?? undefined;
          it.state = info?.newer ? 'update' : 'have';
          it.message = info?.newer
            ? `v${info.latest} is out.`
            : 'You already have the newest Script Hook.';
        }
        continue;
      }
      const m = it.match;
      if (!m) continue;
      const rec = records.find(
        (r) => (m.modId && r.modId === m.modId) || (m.repo && r.repo === m.repo),
      );
      if (rec) {
        it.have = rec.version;
        it.latest = m.version;
        it.state = isNewer(rec.version, m.version) ? 'update' : 'have';
        it.message =
          it.state === 'update'
            ? `Update: ${rec.version} → ${m.version}.`
            : 'Already set up by Alton.';
        continue;
      }
      const same = alreadyHave(m.name, names);
      if (same) {
        it.state = 'have';
        it.message = `You seem to have this already (“${same}”). Pick “Install anyway” if not.`;
      }
    }
  }

  /** In each "or" group, set up only the first one that can be; the rest wait as choices. */
  private pickInGroups(): void {
    const groups = new Map<number, BatchItem[]>();
    for (const it of this.items) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      if (g.some((i) => i.state === 'have')) {
        for (const i of g) if (i.state === 'found' || i.state === 'unsure') i.state = 'choice';
        continue;
      }
      const first = g.find((i) => i.state === 'found' || i.state === 'update');
      for (const i of g)
        if (i !== first && (i.state === 'found' || i.state === 'unsure' || i.state === 'update')) {
          i.state = 'choice';
          i.message = `Another choice for the same thing${first ? ` (going with “${first.match?.name ?? first.text}”)` : ''}.`;
        }
    }
  }

  /** The owner's pick for an item: another result, install anyway, or skip. */
  choose(key: string, pick: { modId?: number; repo?: string } | 'install' | 'skip'): BatchView {
    const it = this.items.find((x) => x.key === key);
    if (!it || this.running) return this.view();
    if (pick === 'skip') it.state = 'skipped';
    else if (pick === 'install') {
      if (it.match || it.scriptHook) {
        it.state = 'found';
        // Choosing one of an "or" group sets the others aside.
        for (const o of this.items)
          if (o !== it && o.group === it.group && ['found', 'update', 'unsure'].includes(o.state))
            o.state = 'choice';
      }
    } else {
      const all = [it.match, ...it.others].filter((h): h is ModHit => !!h);
      const hit = all.find(
        (h) => (pick.modId && h.modId === pick.modId) || (pick.repo && h.repo === pick.repo),
      );
      if (hit) {
        it.others = all.filter((h) => h !== hit);
        it.match = hit;
        it.state = 'found';
      }
    }
    return this.view();
  }

  /* ── Updates ── */

  /** Check what's installed against Nexus/GitHub: Alton's own installs by their source, and
   *  other script/LML mods by name (only clear matches, and only when both versions are known). */
  async checkUpdates(): Promise<BatchView> {
    this.clear();
    this.mode = 'updates';
    const s = await this.opts.status();
    const records = this.installer.installed();
    const items: BatchItem[] = [];
    const add = (
      it: Omit<BatchItem, 'key' | 'group' | 'others' | 'scriptHook'> & { scriptHook?: boolean },
    ): void => {
      items.push({
        others: [],
        scriptHook: false,
        ...it,
        key: String(items.length),
        group: items.length,
      });
    };
    const hook = await this.installer.scriptHookInfo().catch(() => null);
    if (hook?.installed)
      add({
        text: 'Script Hook RDR2',
        scriptHook: true,
        state: hook.newer ? 'update' : 'have',
        match: null,
        have: hook.installed,
        ...(hook.latest ? { latest: hook.latest } : {}),
      });
    for (const r of records) {
      if (r.name === 'Script Hook RDR2') continue;
      const hits = r.modId
        ? await this.search({ id: r.modId })
        : r.repo
          ? await this.search({ repo: r.repo })
          : [];
      const m = hits[0] ?? null;
      const newer = m ? isNewer(r.version, m.version) : null;
      add({
        text: r.name,
        match: m,
        state: newer ? 'update' : 'have',
        ...(r.version ? { have: r.version } : {}),
        ...(m?.version ? { latest: m.version } : {}),
        ...(newer === null && m ? { message: 'Can’t compare versions.' } : {}),
      });
    }
    // Mods put in by hand: script mods' file versions and LML install.xml versions.
    const mine = new Set(records.flatMap((r) => r.files.map((f) => f.toLowerCase())));
    for (const mod of s.mods.filter(
      (m) => m.kind !== 'core' && m.enabled && m.file.toLowerCase() !== 'stream',
    )) {
      const file = mod.kind === 'asi' ? mod.file : `lml/${mod.file}`;
      if ([...mine].some((f) => f === file.toLowerCase() || f.startsWith(`${file.toLowerCase()}/`)))
        continue;
      const version =
        mod.kind === 'asi' ? await fileVersion(join(s.dir, mod.file)) : (mod.version ?? null);
      const p = pickMatch(mod.name, await this.search({ name: mod.name }).catch(() => []));
      if (!p.best || !p.sure || matchScore(mod.name, p.best.name) < 0.5) continue;
      const newer = isNewer(version, p.best.version);
      add({
        text: mod.name,
        match: p.best,
        state: newer ? 'update' : 'have',
        ...(version ? { have: version } : {}),
        ...(p.best.version ? { latest: p.best.version } : {}),
        message: newer
          ? `Looks like ${p.best.name} on Nexus: ${version} → ${p.best.version}.`
          : newer === null
            ? `Looks like ${p.best.name} on Nexus (can’t tell your version).`
            : 'Up to date.',
      });
    }
    this.items = items;
    this.opts.log(
      `RDR2: checked ${items.length} mods for updates, ${items.filter((i) => i.state === 'update').length} to update`,
    );
    return this.view();
  }

  /* ── Getting and installing ── */

  /** Get and plan every chosen mod and update, loaders first. Runs in the background. */
  start(): BatchView {
    if (this.running) return this.view();
    this.running = true;
    this.stop = false;
    void this.run().finally(() => {
      this.running = false;
    });
    return this.view();
  }

  cancel(): BatchView {
    this.stop = true;
    return this.view();
  }

  private async run(): Promise<void> {
    this.premium = await this.installer.isPremium().catch(() => false);
    const todo = installOrder(
      this.items
        .filter((i) => ['found', 'update', 'failed'].includes(i.state) && (i.match || i.scriptHook))
        .map((i) => ({ key: i.key, name: i.match?.name ?? i.text, scriptHook: i.scriptHook })),
    )
      .map((x) => this.items.find((i) => i.key === x.key))
      .filter((i): i is BatchItem => !!i);
    for (const it of todo) {
      if (this.stop) break;
      it.state = 'getting';
      it.message = undefined;
      try {
        const r = it.scriptHook
          ? await this.installer.getScriptHook()
          : it.match?.source === 'github'
            ? await this.installer.fromGitHub(it.match.repo ?? '')
            : this.premium
              ? await this.installer.fromNexus(it.match?.modId ?? 0)
              : await this.byHand(it);
        it.preview = r.preview;
        if (
          r.preview &&
          !r.preview.problem &&
          r.preview.files.length &&
          r.preview.same.length === r.preview.files.length
        ) {
          // Every file is already there, exactly the same: nothing to do.
          this.installer.cancel(r.preview.id);
          it.preview = undefined;
          it.state = 'have';
          it.message = 'Already installed (the same files are there).';
        } else {
          it.state =
            r.preview && !r.preview.problem ? 'ready' : r.preview?.problem ? 'by-hand' : 'failed';
          it.message = r.preview?.problem ?? (r.preview ? undefined : r.result.message);
        }
      } catch (e) {
        it.state = 'failed';
        it.message = e instanceof Error ? e.message : 'Something went wrong.';
      }
    }
  }

  /** Free Nexus account: open the mod's Files page and wait for its archive in Downloads. */
  private async byHand(it: BatchItem): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }> {
    const modId = it.match?.modId ?? 0;
    const dir = this.opts.downloads ?? join(homedir(), 'Downloads');
    const since = Date.now() - 60_000;
    const found = (): string | null => {
      try {
        const f = readdirSync(dir)
          .filter((n) => fromNexusMod(n, modId))
          .map((n) => ({ n, t: statSync(join(dir, n)).mtimeMs }))
          .filter((x) => x.t >= since)
          .sort((a, b) => b.t - a.t)[0];
        return f ? join(dir, f.n) : null;
      } catch {
        return null;
      }
    };
    let file = found();
    if (!file) {
      this.installer.openNexusFiles(modId);
      it.state = 'waiting-download';
      it.message = 'Press “Manual download” (then “Slow download”) on its main file.';
      const until = Date.now() + 15 * 60_000;
      while (!file && Date.now() < until && !this.stop) {
        await new Promise((r) => setTimeout(r, 2000));
        file = found();
      }
      if (!file)
        return { result: { ok: false, message: 'Didn’t see its download arrive, so I moved on.' } };
      let size = -1;
      while (existsSync(file) && statSync(file).size !== size) {
        size = statSync(file).size;
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    it.state = 'getting';
    return this.installer.prepare(file, { origin: { modId, version: it.match?.version ?? '' } });
  }

  /** Install everything that's ready (after the owner's one yes on screen). */
  async installAll(): Promise<{ result: Rdr2Result; view: BatchView }> {
    if (this.running)
      return {
        result: { ok: false, message: 'Still getting mods: wait for it to finish.' },
        view: this.view(),
      };
    let ok = 0;
    const failed: string[] = [];
    for (const it of this.items.filter((i) => i.state === 'ready' && i.preview)) {
      const r = await this.installer.install(it.preview?.id ?? '');
      it.state = r.ok ? 'installed' : 'failed';
      it.message = r.message;
      if (r.ok) ok++;
      else failed.push(it.match?.name ?? it.text);
    }
    return {
      result: {
        ok: failed.length === 0,
        message: `${ok} mod${ok === 1 ? '' : 's'} set up${failed.length ? `; ${failed.join(', ')} didn’t (see each one)` : ''}.`,
      },
      view: this.view(),
    };
  }

  clear(): void {
    for (const it of this.items)
      if (it.preview && it.state === 'ready') this.installer.cancel(it.preview.id);
    this.items = [];
  }

  /* ── Searching Nexus and GitHub ── */

  private async search(q: { name?: string; id?: number; repo?: string }): Promise<ModHit[]> {
    if (this.opts.search) return this.opts.search(q);
    if (q.repo !== undefined)
      return q.repo ? this.githubRepo(q.repo) : this.githubSearch(q.name ?? '');
    const res = await fetch(GQL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Application-Name': 'Alton',
        'Application-Version': app.getVersion(),
      },
      body: JSON.stringify(
        q.id
          ? { query: BY_ID, variables: { id: String(q.id) } }
          : { query: SEARCH, variables: { name: q.name } },
      ),
      signal: AbortSignal.timeout(20_000),
    });
    const j = (await res.json().catch(() => null)) as {
      data?: { mods?: { nodes?: Array<Partial<ModHit>> }; mod?: Partial<ModHit> | null };
    } | null;
    return (j?.data?.mod ? [j.data.mod] : (j?.data?.mods?.nodes ?? []))
      .filter((n) => typeof n.modId === 'number' && typeof n.name === 'string')
      .map((n) => ({
        source: 'nexus' as const,
        modId: n.modId as number,
        name: String(n.name).slice(0, 120),
        summary: String(n.summary ?? '').slice(0, 300),
        author: String(n.author ?? '').slice(0, 80),
        endorsements: Number(n.endorsements) || 0,
        version: String(n.version ?? '').slice(0, 30),
      }));
  }

  private async githubRepo(repo: string): Promise<ModHit[]> {
    const rel = await this.installer.githubLatest(repo);
    if (!rel) return [];
    return [
      {
        source: 'github',
        modId: 0,
        repo,
        name: repo.split('/')[1] ?? repo,
        summary: `GitHub release ${rel.tag}`,
        author: repo.split('/')[0] ?? '',
        endorsements: 0,
        version: rel.tag,
      },
    ];
  }

  private async githubSearch(name: string): Promise<ModHit[]> {
    const q = encodeURIComponent(`${name} rdr2 in:name,description,topics`);
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${q}&sort=stars&per_page=5`,
      {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'Alton' },
        signal: AbortSignal.timeout(20_000),
      },
    );
    const j = (await res.json().catch(() => null)) as {
      items?: Array<{
        full_name?: string;
        name?: string;
        description?: string | null;
        stargazers_count?: number;
        owner?: { login?: string };
      }>;
    } | null;
    return (j?.items ?? [])
      .filter(
        (r) =>
          r.full_name &&
          aboutRdr2(`${r.full_name} ${r.description ?? ''}`) &&
          matchScore(name, r.name ?? '') >= 0.3,
      )
      .map((r) => ({
        source: 'github' as const,
        modId: 0,
        repo: String(r.full_name),
        name: String(r.name ?? r.full_name),
        summary: String(r.description ?? '').slice(0, 300),
        author: String(r.owner?.login ?? ''),
        endorsements: Number(r.stargazers_count) || 0,
        version: '',
      }));
  }
}
