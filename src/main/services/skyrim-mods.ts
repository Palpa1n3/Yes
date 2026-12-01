/** Skyrim Special Edition mods, together with Vortex (see shared/skyrim.ts for how Skyrim is
 *  modded). Alton reads the game and Vortex's folders, explains what's wrong, starts the game
 *  through SKSE, and gets mods into Vortex: Nexus Premium downloads go straight to Vortex's
 *  installer; on a free account the mod's page opens (its "Mod manager download" button sends
 *  it to Vortex) and Alton waits until Vortex has it before opening the next.
 *  Safety: downloads only from Nexus; Alton never edits Vortex's files or the game's Data
 *  folder (Vortex does the installing and deploying); nothing from a mod is run except SKSE's
 *  own launcher, and only when the owner presses "Play with mods". */
import { app, safeStorage } from 'electron';
import { execFile, spawn } from 'node:child_process';
import {
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { mainFiles } from '@shared/cpdeps';
import type { BatchItem, BatchView, Rdr2Result } from '@shared/rdr2';
import {
  alreadyHave,
  installOrder,
  isNewer,
  parseModList,
  pickMatch,
  type ModHit,
} from '@shared/rdr2-install';
import {
  SKSE_NEXUS_ID,
  SKYRIM_DOMAIN,
  SKYRIM_GAME_ID,
  activeFromPluginsTxt,
  addressLibraryFor,
  isVanillaPlugin,
  parseCrashLog,
  parseVortexFolder,
  dllSources,
  parseSksePluginLog,
  pluginAdvice,
  type PluginFix,
  type PluginProblem,
  skyrimIssues,
  type CrashSummary,
  type SkyrimStatus,
  type StagedMod,
} from '@shared/skyrim';
import { nexusDescribe, nexusSearch } from './nexus-graphql';
import { escPath, parseGet } from '@shared/vortex';
import { fileVersion } from './rdr2-installer';
import { SecretStore } from './secret-store';

const API = 'https://api.nexusmods.com/v1';
const GAME = { domain: SKYRIM_DOMAIN, id: SKYRIM_GAME_ID };

const run = (file: string, args: string[]): Promise<string> =>
  new Promise((resolve) =>
    execFile(file, args, { windowsHide: true, timeout: 10_000 }, (_e, out) =>
      resolve(String(out ?? '')),
    ),
  );
const list = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
/** A sub-path that matches whatever case the mod author used ("SKSE/Plugins", "skse/plugins"). */
const findCi = (root: string, ...parts: string[]): string | null => {
  let cur = root;
  for (const p of parts) {
    const hit = list(cur).find((n) => n.toLowerCase() === p.toLowerCase());
    if (!hit) return null;
    cur = join(cur, hit);
  }
  return cur;
};

export interface SkyrimDeps {
  /** Folders where the game might be, best first. */
  candidates(): Promise<Array<{ dir: string; store: SkyrimStatus['store'] }>>;
  log(line: string): void;
  openExternal(url: string): void;
  /** Overrides for tests. */
  appData?: string;
  localAppData?: string;
  documents?: string;
  running?(exe: string): Promise<boolean>;
  /** A file's version (Windows asks PowerShell; tests answer straight away). */
  fileVersion?(path: string): Promise<string | null>;
  search?(q: { name?: string; id?: number }): Promise<ModHit[]>;
  /** Mod summaries by number (replaceable in tests). */
  describe?(ids: number[]): Promise<Map<number, { name: string; summary: string }>>;
}

export class SkyrimMods {
  private readonly key: SecretStore;
  private items: BatchItem[] = [];
  private busy = false;
  private stop = false;
  private mode: BatchView['mode'] = 'list';
  private premium: boolean | null = null;

  constructor(private readonly deps: SkyrimDeps) {
    this.key = new SecretStore(join(app.getPath('userData'), 'nexus-key.bin'), safeStorage);
  }

  private get appData(): string {
    return this.deps.appData ?? process.env.APPDATA ?? '';
  }
  /** Where Vortex keeps the mods. When it deploys it often moves them next to the game (it has
   *  to be the same drive), and its deployment record in Data says where: read that first. */
  private stagingPath = '';
  private get staging(): string {
    return this.stagingPath || join(this.appData, 'Vortex', 'skyrimse', 'mods');
  }
  private findStaging(gameDir: string): void {
    try {
      const rec = JSON.parse(
        readFileSync(join(gameDir, 'Data', 'vortex.deployment.json'), 'utf8'),
      ) as { stagingPath?: unknown };
      const p = typeof rec.stagingPath === 'string' ? rec.stagingPath : '';
      if (p && isDir(p)) {
        this.stagingPath = p;
        return;
      }
    } catch {
      /* no deployment yet: Vortex's usual place */
    }
    this.stagingPath = '';
  }
  /** Locate the game (and so Vortex's mods) without the rest of status(). */
  private async locate(): Promise<{ dir: string; store: SkyrimStatus['store'] } | null> {
    for (const c of await this.deps.candidates())
      if (c.dir && existsSync(join(c.dir, 'SkyrimSE.exe'))) {
        this.findStaging(c.dir);
        return c;
      }
    return null;
  }
  private running(exe: string): Promise<boolean> {
    return this.deps.running
      ? this.deps.running(exe)
      : run('tasklist', ['/FI', `IMAGENAME eq ${exe}`, '/NH']).then((o) =>
          new RegExp(exe.replace('.', '\\.'), 'i').test(o),
        );
  }
  private search(q: { name?: string; id?: number }): Promise<ModHit[]> {
    return this.deps.search ? this.deps.search(q) : nexusSearch(GAME, q);
  }

  /* ── What's there ── */

  async status(): Promise<SkyrimStatus> {
    const at = await this.locate();
    const staged: StagedMod[] = list(this.staging)
      .filter((f) => isDir(join(this.staging, f)))
      .map((f) => ({
        ...parseVortexFolder(f),
        skse: !!findCi(join(this.staging, f), 'SKSE', 'Plugins'),
      }));
    const vortexInstalled =
      existsSync(join(this.appData, 'Vortex')) || !!(await vortexExe().catch(() => ''));
    const vortex = {
      installed: vortexInstalled,
      running: await this.running('Vortex.exe'),
      staged,
    };
    if (!at)
      return {
        found: false,
        dir: '',
        store: null,
        version: '',
        running: false,
        vortex,
        dataPlugins: [],
        activePlugins: [],
        missingPlugins: [],
        deployed: false,
        skse: { installed: false, version: '' },
        addressLibrary: addressLibraryFor(staged),
        crashes: [],
        pluginProblems: [],
      };
    const data = join(at.dir, 'Data');
    const dataFiles = list(data);
    const dataPlugins = dataFiles.filter((f) => /\.es[lmp]$/i.test(f) && !isVanillaPlugin(f));
    const pluginsTxt = join(
      this.deps.localAppData ?? process.env.LOCALAPPDATA ?? '',
      'Skyrim Special Edition',
      'plugins.txt',
    );
    let active: string[] = [];
    try {
      active = activeFromPluginsTxt(readFileSync(pluginsTxt, 'utf8'));
    } catch {
      /* no plugins.txt yet */
    }
    const have = new Set(dataFiles.map((f) => f.toLowerCase()));
    const sksePlugins = findCi(data, 'SKSE', 'Plugins');
    const loader = join(at.dir, 'skse64_loader.exe');
    return {
      found: true,
      dir: at.dir,
      store: at.store,
      version: (await (this.deps.fileVersion ?? fileVersion)(join(at.dir, 'SkyrimSE.exe'))) ?? '',
      running: await this.running('SkyrimSE.exe'),
      vortex,
      dataPlugins,
      activePlugins: active,
      missingPlugins: active.filter((p) => !have.has(p.toLowerCase())),
      deployed:
        dataPlugins.length > 0 ||
        dataFiles.some((f) => /^vortex\.deployment/i.test(f)) ||
        (!!sksePlugins && list(sksePlugins).some((f) => /\.dll$/i.test(f))),
      skse: {
        installed: existsSync(loader),
        // Windows reports SKSE 2.3.1 as "0.2.3.1".
        version: existsSync(loader)
          ? ((await (this.deps.fileVersion ?? fileVersion)(loader)) ?? '').replace(
              /^0\.(?=\d+\.\d+\.\d+$)/,
              '',
            )
          : '',
      },
      addressLibrary: addressLibraryFor(staged),
      crashes: this.crashes(),
      pluginProblems: this.pluginProblems(at.dir, staged),
    };
  }

  /** SKSE plugins that refused to load last time, each matched to the Vortex mod it came from
   *  (Vortex's deployment record says which mod put each DLL there). Only if SKSE's log is
   *  newer than the last time Alton fixed things, so fixed problems don't come back. */
  private pluginProblems(gameDir: string, staged: StagedMod[]): PluginProblem[] {
    const docs = this.deps.documents ?? app.getPath('documents');
    const log = join(docs, 'My Games', 'Skyrim Special Edition', 'SKSE', 'skse64.log');
    let text: string;
    try {
      text = readFileSync(log, 'utf8').slice(0, 400_000);
    } catch {
      return [];
    }
    let sources = new Map<string, string>();
    try {
      sources = dllSources(readFileSync(join(gameDir, 'Data', 'vortex.deployment.json'), 'utf8'));
    } catch {
      /* not deployed by Vortex */
    }
    const byFolder = new Map(staged.map((m) => [m.folder, m]));
    return parseSksePluginLog(text)
      .filter((p) => !this.offFolders.has(sources.get(p.dll.toLowerCase()) ?? ''))
      .map((p) => {
        const folder = sources.get(p.dll.toLowerCase());
        const m = folder ? (byFolder.get(folder) ?? parseVortexFolder(folder)) : undefined;
        return m
          ? { ...p, mod: { folder: m.folder, name: m.name, modId: m.modId, version: m.version } }
          : p;
      });
  }

  /** Each mod whose SKSE plugins won't load: newer version? its own game plugins? advice. */
  async pluginPlan(): Promise<PluginFix[]> {
    const s = await this.status();
    const byMod = new Map<string, PluginProblem[]>();
    for (const p of s.pluginProblems)
      if (p.mod) byMod.set(p.mod.folder, [...(byMod.get(p.mod.folder) ?? []), p]);
    const ids = [...byMod.values()].map((ps) => ps[0]?.mod?.modId).filter((n): n is number => !!n);
    const latest = ids.length ? await this.latestVersions(ids) : new Map<number, string>();
    return [...byMod.entries()].map(([folder, ps]) => {
      const m = ps[0]?.mod;
      const last = m?.modId ? (latest.get(m.modId) ?? '') : '';
      const dir = join(this.staging, folder);
      const base = {
        folder,
        name: m?.name ?? folder,
        modId: m?.modId ?? null,
        version: m?.version ?? '',
        latest: last,
        canUpdate: isNewer(m?.version ?? '', last) === true,
        dlls: ps.map((p) => p.dll),
        reason: ps.some((p) => p.reason === 'game')
          ? ('game' as const)
          : (ps[0]?.reason ?? 'other'),
        hasGamePlugins: list(dir).some((f) => /\.es[lmp]$/i.test(f)),
      };
      return { ...base, advice: pluginAdvice(base) };
    });
  }

  /** Fix one mod the owner chose: update it if Nexus has newer, otherwise switch it off in
   *  Vortex (only while Vortex and Skyrim are closed, after backing up Vortex's settings;
   *  nothing is deleted, and it can be switched back on in Vortex). */
  async fixPlugin(folder: string, action: 'update' | 'off'): Promise<Rdr2Result> {
    const s = await this.status();
    if (!s.found) return { ok: false, message: 'I can’t find Skyrim.' };
    if (s.running) return { ok: false, message: 'Close Skyrim first.' };
    const p = s.pluginProblems.find((x) => x.mod?.folder === folder);
    if (!p?.mod)
      return { ok: false, message: 'That mod isn’t one with a plugin problem any more.' };
    if (action === 'update') {
      if (!p.mod.modId)
        return { ok: false, message: 'I don’t know its Nexus page, so I can’t update it.' };
      const r = await this.getOne(p.mod.modId, p.mod.name);
      this.deps.log(`Skyrim: updating ${p.mod.name} to fix its SKSE plugin`);
      return r;
    }
    if (await this.running('Vortex.exe'))
      return {
        ok: false,
        message: 'Close Vortex first (it only takes changes while it’s closed), then press again.',
      };
    const r = await this.switchOff([folder]);
    if (!r.ok) return r;
    this.deps.log(`Skyrim: switched off ${p.mod.name} in Vortex (its SKSE plugins wouldn’t load)`);
    this.offFolders.add(folder);
    return {
      ok: true,
      message: `${p.mod.name} is switched off in Vortex (its settings were backed up first). Open Vortex and press Deploy so the game stops loading it. You can switch it back on in Vortex any time.`,
    };
  }
  /** Mods Alton switched off this session (their problems no longer count). */
  private offFolders = new Set<string>();

  /** Newest versions on Nexus, by mod number. */
  private async latestVersions(ids: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    for (const id of ids) {
      const hit = (await this.search({ id }).catch(() => []))[0];
      if (hit?.version) out.set(id, hit.version);
    }
    return out;
  }

  /** Switch mods off in Vortex's active Skyrim profile, through Vortex's own command line. */
  private async switchOff(folders: string[]): Promise<Rdr2Result> {
    const exe = await vortexExe().catch(() => '');
    if (!exe) return { ok: false, message: 'Vortex isn’t installed where I expected.' };
    const state = join(this.appData, 'Vortex', 'state.v2');
    if (!existsSync(state))
      return {
        ok: false,
        message: 'Vortex’s settings aren’t where I expected, so I changed nothing.',
      };
    // Back up Vortex's settings first (the last 3 are kept).
    const root = join(app.getPath('userData'), 'vortex-backups-skyrim');
    mkdirSync(root, { recursive: true });
    cpSync(state, join(root, new Date().toISOString().replace(/[:.]/g, '-')), { recursive: true });
    for (const old of readdirSync(root).sort().slice(0, -3))
      rmSync(join(root, old), { recursive: true, force: true });
    const cli = (args: string[]): Promise<{ out: string; err: string }> =>
      new Promise((ok) =>
        execFile(
          exe,
          args,
          { windowsHide: true, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 },
          (_e, out, err) => ok({ out: String(out ?? ''), err: String(err ?? '') }),
        ),
      );
    const key = 'settings.profiles.lastActiveProfile.skyrimse';
    const pid = parseGet((await cli(['--get', key])).out).get(key);
    if (typeof pid !== 'string' || !pid)
      return {
        ok: false,
        message: 'I couldn’t read Vortex’s Skyrim profile, so I changed nothing.',
      };
    const args = folders.flatMap((f) => [
      '--set',
      `persistent.profiles.${escPath(pid)}.modState.${escPath(f)}.enabled=false`,
    ]);
    const r = await cli(args);
    if (r.err.trim()) return { ok: false, message: `Vortex said: ${r.err.trim().slice(0, 200)}` };
    return { ok: true, message: 'Switched off.' };
  }

  /** The newest crash logs (Crash Logger and friends write them next to SKSE's logs). */
  private crashes(): CrashSummary[] {
    const docs = this.deps.documents ?? app.getPath('documents');
    const base = join(docs, 'My Games', 'Skyrim Special Edition', 'SKSE');
    const files = [base, join(base, 'Crashlogs')].flatMap((d) =>
      list(d)
        .filter((f) => /^crash.*\.(log|txt)$/i.test(f))
        .map((f) => ({ p: join(d, f), f, t: statSync(join(d, f)).mtimeMs })),
    );
    return files
      .sort((a, b) => b.t - a.t)
      .slice(0, 3)
      .map((x) => {
        try {
          return parseCrashLog(readFileSync(x.p, 'utf8').slice(0, 300_000), x.f, x.t);
        } catch {
          return { file: x.f, at: x.t, error: 'Crash', suspects: [] };
        }
      });
  }

  /* ── Doing things ── */

  /** Start Skyrim through SKSE's launcher (the owner pressed "Play with mods"). */
  async play(): Promise<Rdr2Result> {
    const s = await this.status();
    if (!s.found) return { ok: false, message: 'I can’t find Skyrim.' };
    if (s.running) return { ok: true, message: 'Skyrim is already running.' };
    const loader = join(s.dir, 'skse64_loader.exe');
    if (!existsSync(loader))
      return {
        ok: false,
        message: 'SKSE isn’t installed yet, so there’s nothing to start mods with.',
      };
    spawn(loader, [], { cwd: s.dir, detached: true, stdio: 'ignore' }).unref();
    this.deps.log('Skyrim started through SKSE (Play with mods)');
    return { ok: true, message: 'Starting Skyrim with mods…' };
  }

  async openVortex(): Promise<Rdr2Result> {
    const exe = await vortexExe().catch(() => '');
    if (!exe) {
      this.deps.openExternal('https://www.nexusmods.com/about/vortex/');
      return {
        ok: false,
        message: 'Vortex isn’t installed: I opened its page. Install it, then come back.',
      };
    }
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true, message: 'Opening Vortex.' };
  }

  /** Get SKSE (Vortex installs it into the game folder). */
  async getSkse(): Promise<Rdr2Result> {
    return this.getOne(SKSE_NEXUS_ID, 'SKSE');
  }

  /** One mod into Vortex: Premium downloads it here and hands it over; free opens its page. */
  private async getOne(modId: number, name: string): Promise<Rdr2Result> {
    if (this.premium === null) this.premium = await this.isPremium().catch(() => false);
    if (!this.premium) {
      this.deps.openExternal(`https://www.nexusmods.com/${SKYRIM_DOMAIN}/mods/${modId}?tab=files`);
      return {
        ok: true,
        message: `Opened ${name} on Nexus: press “Mod manager download” on its main file, and Vortex installs it.`,
      };
    }
    const k = (await this.key.get()) ?? '';
    const files = (await this.nexus(`/games/${SKYRIM_DOMAIN}/mods/${modId}/files.json`, k)) as {
      files?: Array<{
        file_id?: number;
        file_name?: string;
        category_name?: string | null;
        is_primary?: boolean;
        uploaded_timestamp?: number;
      }>;
    } | null;
    const main = mainFiles(
      (files?.files ?? []).map((f) => ({
        id: f.file_id ?? 0,
        name: f.file_name ?? '',
        category: f.category_name ?? '',
        primary: f.is_primary === true,
        at: f.uploaded_timestamp ?? 0,
      })),
    )[0];
    if (!main) {
      this.deps.openExternal(`https://www.nexusmods.com/${SKYRIM_DOMAIN}/mods/${modId}?tab=files`);
      return { ok: true, message: `${name} has no single main file, so I opened its page.` };
    }
    const links = (await this.nexus(
      `/games/${SKYRIM_DOMAIN}/mods/${modId}/files/${main.id}/download_link.json`,
      k,
    )) as Array<{ URI?: string }> | null;
    const url =
      (Array.isArray(links) ? links : []).find((l) => typeof l.URI === 'string')?.URI ?? '';
    if (!/^https:\/\/[\w.-]*nexus[\w.-]*\.(com|net)\//i.test(url))
      return { ok: false, message: 'Nexus didn’t give a download link.' };
    const dir = join(this.appData, 'Vortex', 'downloads', 'skyrimse');
    mkdirSync(dir, { recursive: true });
    const dest = join(dir, (main.name || `${modId}.zip`).replace(/[<>:"/\\|?*]+/g, '_'));
    await download(url, dest);
    const exe = await vortexExe();
    spawn(exe, ['--install-archive', dest], { detached: true, stdio: 'ignore' }).unref();
    this.deps.log(`Skyrim: downloaded ${name} and sent it to Vortex`);
    return { ok: true, message: `Downloaded ${name}; Vortex is installing it.` };
  }

  /* ── A list of mods (like RDR2's, with Vortex doing the installing) ── */

  view(): BatchView {
    return { items: this.items, running: this.busy, premium: this.premium, mode: this.mode };
  }

  async find(text: string): Promise<BatchView> {
    this.mode = 'list';
    const qs = parseModList(text.replace(/skyrimspecialedition/gi, 'reddeadredemption2'));
    // (parseModList reads Nexus links for any game: the swap above lets it read Skyrim links.)
    const s = await this.status();
    const byId = new Map(s.vortex.staged.filter((m) => m.modId).map((m) => [m.modId as number, m]));
    this.items = qs.map((q, i) => ({
      key: String(i),
      text: q.text,
      scriptHook: false,
      group: q.group,
      state: q.byHand || q.repo ? 'by-hand' : 'looking',
      match: null,
      others: [],
      ...(q.byHand || q.repo
        ? {
            link: q.byHand ?? q.url ?? '',
            message: 'Not on Nexus: get it from its page, then drag it into Vortex.',
          }
        : {}),
    }));
    for (let i = 0; i < qs.length; i += 6)
      await Promise.all(
        qs.slice(i, i + 6).map(async (q, k) => {
          const it = this.items[i + k];
          if (!it || it.state === 'by-hand') return;
          try {
            if (q.modId) {
              it.match = (await this.search({ id: q.modId }))[0] ?? null;
              it.state = it.match ? 'found' : 'not-found';
            } else {
              const p = pickMatch(q.text, await this.search({ name: q.text }));
              it.match = p.best;
              it.others = p.others;
              it.state = !p.best ? 'not-found' : p.sure ? 'found' : 'unsure';
            }
          } catch {
            it.state = 'not-found';
          }
          const m = it.match;
          if (!m) return;
          const mine = byId.get(m.modId);
          if (mine) {
            it.have = mine.version;
            it.latest = m.version;
            it.state = isNewer(mine.version, m.version) ? 'update' : 'have';
            it.message =
              it.state === 'update'
                ? `Update: ${mine.version} → ${m.version}.`
                : 'Already in Vortex.';
          } else {
            const same = alreadyHave(
              m.name,
              s.vortex.staged.map((x) => x.name),
            );
            if (same) {
              it.state = 'have';
              it.message = `Looks like you have it (“${same}”). Pick “Install anyway” if not.`;
            }
          }
        }),
      );
    this.pickInGroups();
    return this.view();
  }

  private pickInGroups(): void {
    const groups = new Map<number, BatchItem[]>();
    for (const it of this.items) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const first = g.find((i) => ['found', 'update', 'have'].includes(i.state));
      for (const i of g)
        if (i !== first && ['found', 'unsure', 'update'].includes(i.state)) i.state = 'choice';
    }
  }

  choose(key: string, pick: { modId?: number } | 'install' | 'skip'): BatchView {
    const it = this.items.find((x) => x.key === key);
    if (!it || this.busy) return this.view();
    if (pick === 'skip') it.state = 'skipped';
    else if (pick === 'install') {
      if (it.match) {
        it.state = 'found';
        for (const o of this.items)
          if (o !== it && o.group === it.group && ['found', 'update', 'unsure'].includes(o.state))
            o.state = 'choice';
      }
    } else {
      const all = [it.match, ...it.others].filter((h): h is ModHit => !!h);
      const hit = all.find((h) => h.modId === pick.modId);
      if (hit) {
        it.others = all.filter((h) => h !== hit);
        it.match = hit;
        it.state = 'found';
      }
    }
    return this.view();
  }

  /** Updates: Vortex's mods against Nexus's newest versions. */
  /** What each of the owner's mods does: Nexus's summary for every mod Vortex has (kept for a
   *  day, so opening the page again is instant). Keys are Vortex folder names. */
  private described: { at: number; map: Record<string, string> } | null = null;
  async describe(): Promise<Record<string, string>> {
    if (this.described && Date.now() - this.described.at < 86_400_000) return this.described.map;
    await this.locate();
    const staged = list(this.staging)
      .filter((f) => isDir(join(this.staging, f)))
      .map(parseVortexFolder)
      .filter((m) => m.modId);
    const got = await (this.deps.describe ?? ((ids: number[]) => nexusDescribe(GAME, ids)))(
      staged.map((m) => m.modId as number),
    );
    const map: Record<string, string> = {};
    for (const m of staged) {
      const d = got.get(m.modId as number);
      if (d?.summary) map[m.folder] = d.summary;
    }
    this.described = { at: Date.now(), map };
    return map;
  }

  /** For Alton's chat ("what mods have I got and what do they do?"): read-only. */
  async tool(): Promise<unknown> {
    const s = await this.status();
    if (!s.found)
      return { error: 'Skyrim Special Edition isn’t installed (or Alton can’t find it).' };
    const about = await this.describe().catch(() => ({}) as Record<string, string>);
    const mods = s.vortex.staged.filter((m) => !m.collection);
    return {
      game: `Skyrim Special Edition ${s.version}`,
      modsInVortex: mods.length,
      inTheGame: s.deployed,
      skse: s.skse.installed ? `installed (${s.skse.version})` : 'missing',
      addressLibrary: s.addressLibrary || 'unknown',
      problems: skyrimIssues(s)
        .filter((i) => i.level !== 'ok')
        .map((i) => i.text),
      lastCrash: s.crashes[0] ?? null,
      mods: mods
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 200)
        .map((m) => ({
          name: m.name,
          ...(m.version ? { version: m.version } : {}),
          ...(about[m.folder] ? { whatItDoes: about[m.folder] } : {}),
          ...(m.skse ? { needsSkse: true } : {}),
        })),
    };
  }

  async checkUpdates(): Promise<BatchView> {
    this.mode = 'updates';
    const s = await this.status();
    const mods = s.vortex.staged.filter((m) => m.modId && !m.collection);
    const items: BatchItem[] = [];
    for (let i = 0; i < mods.length; i += 6)
      await Promise.all(
        mods.slice(i, i + 6).map(async (m) => {
          const hit = (await this.search({ id: m.modId as number }).catch(() => []))[0];
          if (!hit) return;
          const newer = isNewer(m.version, hit.version);
          items.push({
            key: String(m.modId),
            text: m.name,
            scriptHook: false,
            group: m.modId as number,
            state: newer ? 'update' : 'have',
            match: hit,
            others: [],
            have: m.version,
            latest: hit.version,
            ...(newer === null ? { message: 'Can’t compare versions.' } : {}),
          });
        }),
      );
    this.items = items.sort(
      (a, b) =>
        Number(b.state === 'update') - Number(a.state === 'update') || a.text.localeCompare(b.text),
    );
    return this.view();
  }

  /** Get every chosen mod into Vortex (loaders like SKSE and Address Library first). */
  start(): BatchView {
    if (this.busy) return this.view();
    this.busy = true;
    this.stop = false;
    void this.runAll().finally(() => {
      this.busy = false;
    });
    return this.view();
  }

  cancel(): BatchView {
    this.stop = true;
    return this.view();
  }

  private async runAll(): Promise<void> {
    this.premium = await this.isPremium().catch(() => false);
    const rank = (n: string): number =>
      /script extender|skse/i.test(n) ? 0 : /address library/i.test(n) ? 1 : 2;
    const todo = installOrder(
      this.items
        .filter((i) => ['found', 'update', 'failed'].includes(i.state) && i.match)
        .map((i) => ({ key: i.key, name: i.match?.name ?? i.text })),
    )
      .sort((a, b) => rank(a.name) - rank(b.name))
      .map((x) => this.items.find((i) => i.key === x.key))
      .filter((i): i is BatchItem => !!i);
    for (const it of todo) {
      if (this.stop || !it.match) break;
      it.state = 'getting';
      try {
        const before = new Set(list(this.staging));
        const r = await this.getOne(it.match.modId, it.match.name);
        if (!r.ok) {
          it.state = 'failed';
          it.message = r.message;
          continue;
        }
        // Wait until Vortex has it (a new folder with this mod's number), up to 15 minutes.
        it.state = this.premium ? 'getting' : 'waiting-download';
        it.message = this.premium
          ? 'Vortex is installing it…'
          : 'Press “Mod manager download” on its page.';
        const until = Date.now() + 15 * 60_000;
        let done = false;
        while (!done && Date.now() < until && !this.stop) {
          await new Promise((res) => setTimeout(res, 2500));
          done = list(this.staging).some(
            (f) => !before.has(f) && parseVortexFolder(f).modId === it.match?.modId,
          );
        }
        it.state = done ? 'installed' : 'failed';
        it.message = done
          ? 'In Vortex. If it asks you to pick options, choose them there.'
          : 'Didn’t see it arrive in Vortex, so I moved on.';
      } catch (e) {
        it.state = 'failed';
        it.message = e instanceof Error ? e.message : 'Something went wrong.';
      }
    }
    this.deps.log(
      `Skyrim: ${todo.filter((t) => t.state === 'installed').length} mods sent to Vortex`,
    );
  }

  /* ── Nexus ── */

  private async isPremium(): Promise<boolean> {
    const k = await this.key.get().catch(() => '');
    if (!k) return false;
    const me = (await this.nexus('/users/validate.json', k)) as { is_premium?: boolean } | null;
    return me?.is_premium === true;
  }

  private async nexus(path: string, k: string): Promise<unknown> {
    const r = await fetch(`${API}${path}`, {
      headers: {
        apikey: k,
        accept: 'application/json',
        'Application-Name': 'Alton',
        'Application-Version': app.getVersion(),
      },
      signal: AbortSignal.timeout(20_000),
    });
    return r.json().catch(() => null);
  }
}

/** Vortex.exe (from its nxm:// registration, else the usual place). */
export async function vortexExe(): Promise<string> {
  const out = await run('reg', ['query', 'HKCR\\nxm\\shell\\open\\command', '/ve']);
  const exe =
    /"([^"]*Vortex\.exe)"/i.exec(out)?.[1] ??
    'C:\\Program Files\\Black Tree Gaming Ltd\\Vortex\\Vortex.exe';
  if (!existsSync(exe)) throw new Error('Vortex isn’t installed');
  return exe;
}

async function download(url: string, dest: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  if (!/(^|\.)nexus[\w.-]*\.(com|net)$/i.test(new URL(res.url).host))
    throw new Error('the download went somewhere unexpected');
  const out = createWriteStream(`${dest}.part`);
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()));
    }
    await new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok())));
  } catch (e) {
    out.destroy();
    rmSync(`${dest}.part`, { force: true });
    throw e;
  }
  renameSync(`${dest}.part`, dest);
}
