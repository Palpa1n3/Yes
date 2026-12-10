/** Installing a downloaded mod (Stage H2b). First a plan the owner reads (where, why, what it
 *  adds and replaces, what's skipped, how to undo); nothing changes until they press Install.
 *  - Red Dead and Sons of the Forest go through their own mod tools (their layouts, checks and
 *    records, so their Remove buttons keep working).
 *  - Minecraft: the jar goes into a profile's mods folder that fits the file.
 *  - Skyrim and Cyberpunk are looked after by Vortex: Alton doesn't touch their folders.
 *  - Any other game: only into a folder in that game that the owner picks (or one whose folders
 *    match the mod's), never a guess.
 *  Programs and scripts are never copied or run. A file that would be replaced is moved aside
 *  first (kept), and a failed install is undone. Nothing is deleted. */
import { readJsonSafe } from './safe-json';
import { createHash, randomUUID } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import type { LibraryGame } from '@shared/game-library';
import {
  matchingTops,
  mcFit,
  planFolder,
  type InstallChoice,
  type InstallRoute,
  type ModInstallPlan,
  type ModInstallRecord,
  fileOwners,
} from '@shared/mod-install';
import { safeFileName, type ModDownload } from '@shared/mod-downloads';
import { SOURCE_LABEL } from '@shared/mod-sources';
import { DISABLED_DIR, type Rdr2Preview, type Rdr2Result } from '@shared/rdr2';

const ARCHIVE = /\.(zip|7z|rar)$/i;
const MAX_FILES = 20_000;
const MAX_BYTES = 30 * 1024 ** 3;

/** Red Dead's and Sons of the Forest's own mod tools (prepare → review → install). */
export interface PrepTool {
  prepare(
    archive: string,
    opts: { origin?: { modId?: number; version?: string }; source?: string; expectModId?: number },
  ): Promise<{ result: Rdr2Result; preview?: Rdr2Preview }>;
  install(id: string): Promise<Rdr2Result>;
  cancel(id: string): void;
  /** What this tool set up (Red Dead), and taking one out (moved aside, never deleted). */
  installed?(): Array<{ name: string; at: number; files: string[]; version?: string }>;
  remove?(name: string): Promise<Rdr2Result>;
}

export interface McTarget {
  id: string;
  name: string;
  launcher: string;
  loader: string;
  gameVersion: string;
  modsDir: string;
  current: boolean;
}

export interface ModInstallerDeps {
  home: string;
  download(id: string): ModDownload | undefined;
  game(key: string): LibraryGame | undefined;
  tools(): { rdr2?: PrepTool; sotf?: PrepTool };
  mcProfiles(): McTarget[];
  /** Is anything running from inside this folder? */
  /** null: couldn't tell (then nothing is installed). */
  running(dir: string): Promise<boolean | null>;
  /** The owner picks a folder (starting in the game's folder), or null. */
  pickFolder(start: string): Promise<string | null>;
  unpack(archive: string, dest: string): Promise<boolean>;
  log(line: string): void;
  now?(): number;
}

interface Held {
  plan: ModInstallPlan;
  d: ModDownload;
  game: LibraryGame;
  /** rdr2/sotf: the tool's own prepared id. */
  toolId?: string;
  /** folder: unpacked files and where each goes. */
  staging?: string;
  placements?: Array<{ from: string; to: string }>;
  root?: string;
}

const inside = (root: string, p: string): boolean =>
  resolve(p)
    .toLowerCase()
    .startsWith(resolve(root).toLowerCase() + sep);
const insideOrSame = (root: string, p: string): boolean =>
  resolve(p).toLowerCase() === resolve(root).toLowerCase() || inside(root, p);

function sameFile(a: string, b: string): boolean {
  try {
    const sa = statSync(a);
    const sb = statSync(b);
    if (!sa.isFile() || !sb.isFile() || sa.size !== sb.size || sa.size > 512 * 1024 ** 2)
      return false;
    return readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

const sha256 = (p: string): string => createHash('sha256').update(readFileSync(p)).digest('hex');

/** Every regular file under a folder (no links), or null if there are too many / too big. */
export function walk(root: string): string[] | null {
  const out: string[] = [];
  let bytes = 0;
  const go = (dir: string, rel: string): boolean => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) continue;
      const r = rel ? `${rel}/${n}` : n;
      if (st.isDirectory()) {
        if (!go(p, r)) return false;
      } else if (st.isFile()) {
        out.push(r);
        bytes += st.size;
        if (out.length > MAX_FILES || bytes > MAX_BYTES) return false;
      }
    }
    return true;
  };
  return go(root, '') ? out : null;
}

const VORTEX_TABS = new Set(['skyrim', 'mods']);

export class ModInstaller {
  private readonly held = new Map<string, Held>();
  private readonly now: () => number;

  constructor(private readonly d: ModInstallerDeps) {
    this.now = d.now ?? Date.now;
  }

  private get recordsFile(): string {
    return join(this.d.home, 'mod-installs.json');
  }

  records(): ModInstallRecord[] {
    try {
      const j = readJsonSafe(this.recordsFile);
      return Array.isArray(j) ? (j as ModInstallRecord[]) : [];
    } catch {
      return [];
    }
  }

  /* ── Installed mods (Stage H3): switch off, on, take out. Files are moved, never deleted,
   *  and only if they're exactly what Alton put there (checked by SHA-256). ── */

  private gameDirOf(r: ModInstallRecord): string {
    return this.d.game(r.gameKey)?.dir || r.root;
  }

  /** Where a record's file is now. */
  private nowAt(r: ModInstallRecord, path: string): string {
    if (!r.off) return join(r.root, path);
    return r.route === 'minecraft' ? join(r.root, `${path}.disabled`) : join(r.off.dir, path);
  }

  /** Before changing a game's files: closed, and sure of it. */
  private async readyToChange(r: ModInstallRecord): Promise<Rdr2Result | null> {
    if (r.route !== 'folder') return null;
    const run = await this.d.running(this.gameDirOf(r));
    if (run === null)
      return {
        ok: false,
        message: `Alton couldn’t check whether ${r.gameName} is running, so it stopped. Try again.`,
      };
    return run ? { ok: false, message: `Close ${r.gameName} first.` } : null;
  }

  /** Move a record's files from where they are to `dest(path)`. Files that changed since
   *  Alton installed them are left alone (and listed). */
  private moveFiles(
    r: ModInstallRecord,
    dest: (path: string) => string,
  ): { moved: string[]; changed: string[]; missing: string[]; failed: string[] } {
    const out = {
      moved: [] as string[],
      changed: [] as string[],
      missing: [] as string[],
      failed: [] as string[],
    };
    for (const f of r.files) {
      const from = this.nowAt(r, f.path);
      if (!existsSync(from)) {
        out.missing.push(f.path);
        continue;
      }
      try {
        if (sha256(from) !== f.sha256) {
          out.changed.push(f.path);
          continue;
        }
        const to = dest(f.path);
        if (existsSync(to)) throw new Error('already there');
        mkdirSync(dirname(to), { recursive: true });
        renameSync(from, to);
        out.moved.push(f.path);
      } catch {
        out.failed.push(f.path);
      }
    }
    return out;
  }

  /** Put the game's own files back where the mod had replaced them (only into empty places). */
  private restoreReplaced(r: ModInstallRecord): ModInstallRecord['replaced'] {
    const left: ModInstallRecord['replaced'] = [];
    for (const x of r.replaced) {
      const to = join(r.root, x.to);
      try {
        if (existsSync(x.backup) && !existsSync(to)) {
          mkdirSync(dirname(to), { recursive: true });
          renameSync(x.backup, to);
        } else if (existsSync(x.backup)) left.push(x);
      } catch {
        left.push(x);
      }
    }
    return left;
  }

  private note(name: string, verb: string, m: ReturnType<ModInstaller['moveFiles']>): string {
    const bits = [`${name}: ${m.moved.length} file${m.moved.length === 1 ? '' : 's'} ${verb}`];
    if (m.changed.length)
      bits.push(
        `${m.changed.length} changed since Alton installed ${m.changed.length === 1 ? 'it' : 'them'}, so left alone (${m.changed.slice(0, 3).join(', ')})`,
      );
    if (m.failed.length) bits.push(`${m.failed.length} couldn’t be moved (in use?)`);
    if (m.missing.length) bits.push(`${m.missing.length} already gone`);
    return `${bits.join('; ')}.`;
  }

  async switchOff(id: string): Promise<Rdr2Result> {
    const list = this.records();
    const r = list.find((x) => x.id === id);
    if (!r) return { ok: false, message: 'Alton didn’t install that one.' };
    if (r.off) return { ok: false, message: `${r.name} is already off.` };
    const ready = await this.readyToChange(r);
    if (ready) return ready;
    const stamp = this.now();
    const dir =
      r.route === 'minecraft'
        ? r.root
        : join(this.gameDirOf(r), DISABLED_DIR, 'off', `${safeName(r.name)}-${r.id.slice(0, 8)}`);
    const m = this.moveFiles(r, (p) =>
      r.route === 'minecraft' ? join(r.root, `${p}.disabled`) : join(dir, p),
    );
    if (!m.moved.length) return { ok: false, message: this.note(r.name, 'switched off', m) };
    // Files that didn't move stay tracked as "on" would be confusing: off means all moved.
    r.files = r.files.filter((f) => m.moved.includes(f.path) || m.missing.includes(f.path));
    const stillChanged = m.changed.length + m.failed.length;
    r.replaced = this.restoreReplaced(r);
    r.off = { at: stamp, dir };
    this.saveRecords(list);
    this.d.log(`Switched off ${r.name} (${r.gameName}): ${m.moved.length} files to ${dir}`);
    return {
      ok: !stillChanged,
      message:
        this.note(r.name, 'switched off', m) +
        (stillChanged ? ' Those files are no longer tracked by Alton.' : ''),
    };
  }

  async switchOn(id: string): Promise<Rdr2Result> {
    const list = this.records();
    const r = list.find((x) => x.id === id);
    if (!r) return { ok: false, message: 'Alton didn’t install that one.' };
    if (!r.off) return { ok: false, message: `${r.name} is already on.` };
    const ready = await this.readyToChange(r);
    if (ready) return ready;
    const stamp = this.now();
    // Anything now in its places is moved aside first (kept), like an install.
    const backupRoot =
      r.route === 'minecraft'
        ? join(r.root, '_alton_backup', String(stamp))
        : join(this.gameDirOf(r), DISABLED_DIR, 'replaced', String(stamp));
    const replaced: ModInstallRecord['replaced'] = [];
    for (const f of r.files) {
      const to = join(r.root, f.path);
      if (existsSync(this.nowAt(r, f.path)) && existsSync(to)) {
        try {
          const backup = join(backupRoot, f.path);
          mkdirSync(dirname(backup), { recursive: true });
          renameSync(to, backup);
          replaced.push({ to: f.path, backup });
        } catch {
          return { ok: false, message: `${f.path} is in use, so nothing was switched on.` };
        }
      }
    }
    const m = this.moveFiles(r, (p) => join(r.root, p));
    r.files = r.files.filter((f) => m.moved.includes(f.path));
    r.replaced = [...r.replaced, ...replaced];
    delete r.off;
    this.saveRecords(list);
    this.d.log(`Switched on ${r.name} (${r.gameName}): ${m.moved.length} files back`);
    return { ok: m.moved.length > 0, message: this.note(r.name, 'switched back on', m) };
  }

  /** Take a mod out: its files move into "Alton disabled mods/removed" (Minecraft:
   *  "_alton_backup"), and the game's own files it replaced go back. */
  async takeOut(id: string): Promise<Rdr2Result> {
    const list = this.records();
    const r = list.find((x) => x.id === id);
    if (!r) return { ok: false, message: 'Alton didn’t install that one.' };
    const ready = await this.readyToChange(r);
    if (ready) return ready;
    const stamp = this.now();
    const dir =
      r.route === 'minecraft'
        ? join(r.root, '_alton_backup', `removed-${stamp}`)
        : join(this.gameDirOf(r), DISABLED_DIR, 'removed', `${safeName(r.name)}-${stamp}`);
    const m = this.moveFiles(r, (p) => join(dir, p));
    const left = r.files.filter((f) => m.changed.includes(f.path) || m.failed.includes(f.path));
    if (!r.off) r.replaced = this.restoreReplaced(r);
    if (left.length) {
      r.files = left;
      this.saveRecords(list);
    } else this.saveRecords(list.filter((x) => x.id !== id));
    this.d.log(`Took out ${r.name} (${r.gameName}): ${m.moved.length} files to ${dir}`);
    return {
      ok: !left.length,
      message: this.note(
        r.name,
        `moved to “${r.route === 'minecraft' ? '_alton_backup' : DISABLED_DIR}”`,
        m,
      ),
    };
  }

  private saveRecords(list: ModInstallRecord[]): void {
    mkdirSync(this.d.home, { recursive: true });
    writeFileSync(`${this.recordsFile}.tmp`, JSON.stringify(list.slice(0, 2000)));
    renameSync(`${this.recordsFile}.tmp`, this.recordsFile);
  }

  /** A new install; an older version of the same mod in the same place is folded into it
   *  (its files that the new one didn't replace stay tracked, so taking it out is exact). */
  private addRecord(r: ModInstallRecord, notCarried: string[] = []): void {
    const same = (x: ModInstallRecord) =>
      x.gameKey === r.gameKey &&
      x.modSource === r.modSource &&
      x.modId === r.modId &&
      x.route === r.route &&
      x.root.toLowerCase() === r.root.toLowerCase() &&
      !x.off;
    const old = this.records().filter(same);
    // What the new version replaced of the old version is mod files, not the game's own:
    // taking it out must not bring the old version back, only the game's originals.
    const oldPaths = new Set(old.flatMap((o) => o.files.map((f) => f.path.toLowerCase())));
    const keep = r.replaced.filter((x) => !oldPaths.has(x.to.toLowerCase()));
    const kept = new Set(keep.map((x) => x.to.toLowerCase()));
    r.replaced = [
      ...keep,
      ...old
        .flatMap((o) => o.replaced)
        .filter((x) => !kept.has(x.to.toLowerCase()) && existsSync(x.backup)),
    ];
    // Moved aside by this update, or the game's own file put back: no longer the mod's.
    const have = new Set(
      [...r.files, ...notCarried.map((path) => ({ path }))].map((f) => f.path.toLowerCase()),
    );
    for (const o of old)
      for (const f of o.files)
        if (!have.has(f.path.toLowerCase()) && existsSync(join(r.root, f.path))) {
          r.files.push(f);
          have.add(f.path.toLowerCase());
        }
    this.saveRecords([r, ...this.records().filter((x) => !same(x))]);
  }

  /** An update: Alton's earlier install of the same mod in the same place, and its files the
   *  new version doesn't bring (a versioned name like "sodium-0.6.0.jar"). */
  private olderFiles(
    h: Held,
    root: string,
    newPaths: string[],
  ): Array<{ path: string; sha256: string }> {
    const fresh = new Set(newPaths.map((x) => x.toLowerCase()));
    const seen = new Set<string>();
    const out: Array<{ path: string; sha256: string }> = [];
    for (const r of this.records())
      if (
        r.gameKey === h.game.key &&
        r.modSource === h.d.source &&
        r.modId === h.d.modId &&
        r.route === h.plan.route &&
        r.root.toLowerCase() === root.toLowerCase() &&
        !r.off
      )
        for (const f of r.files) {
          const k = f.path.toLowerCase();
          if (fresh.has(k) || seen.has(k) || !existsSync(join(root, f.path))) continue;
          seen.add(k);
          out.push(f);
        }
    return out;
  }

  private setOlder(h: Held, root: string, newPaths: string[]): void {
    const older = this.olderFiles(h, root, newPaths).map((f) => f.path);
    if (older.length) h.plan.older = older;
    else delete h.plan.older;
  }

  routeFor(d: ModDownload, g: LibraryGame): InstallRoute {
    if (g.modTab === 'rdr2') return 'rdr2';
    if (g.modTab === 'sotf') return 'sotf';
    // Only Modrinth files go into Minecraft Java profiles.
    if (d.source === 'modrinth') return 'minecraft';
    if (g.modTab && VORTEX_TABS.has(g.modTab)) return 'vortex';
    return 'folder';
  }

  /** Make the plan for a finished download. Nothing in the game changes. */
  async plan(downloadId: string): Promise<ModInstallPlan> {
    const d = this.d.download(downloadId);
    if (!d || d.state !== 'done' || !d.path || !existsSync(d.path))
      throw new Error('That download isn’t finished, or its file has gone.');
    const g = this.d.game(d.gameKey);
    if (!g || g.status !== 'installed') throw new Error(`${d.gameName} isn’t installed now.`);
    // One plan per download at a time.
    for (const [id, h] of this.held) if (h.d.id === d.id) this.cancel(id);
    const route = this.routeFor(d, g);
    const base: ModInstallPlan = {
      id: randomUUID(),
      downloadId: d.id,
      gameName: g.name,
      route,
      name: d.modName,
      where: '',
      why: '',
      files: [],
      replaces: [],
      same: [],
      skipped: [],
      missing: [],
      hints: [],
      source: `Downloaded by Alton from ${SOURCE_LABEL[d.source]}${d.checked ? ` (${d.checked})` : ''}.`,
      undo: '',
    };
    const held: Held = { plan: base, d, game: g };

    if (route === 'rdr2' || route === 'sotf') {
      const tool = this.d.tools()[route];
      const label = route === 'rdr2' ? 'Red Dead mods' : 'Sons of the Forest mods';
      if (!tool) throw new Error(`Open Games › ${label} once, then try again.`);
      const r = await tool.prepare(d.path, {
        origin: { ...(Number(d.modId) ? { modId: Number(d.modId) } : {}), version: d.version },
        source: base.source,
        ...(route === 'sotf' && Number(d.modId) ? { expectModId: Number(d.modId) } : {}),
      });
      const p = r.preview;
      if (!p) throw new Error(r.result.message);
      held.toolId = p.id;
      Object.assign(base, {
        name: p.name,
        where: route === 'rdr2' ? `${g.name}’s folder (${g.dir})` : `${g.name}’s Mods folder`,
        why:
          route === 'rdr2'
            ? 'Red Dead’s mod layout (Script Hook and Lenny’s Mod Loader), worked out by Alton’s Red Dead mod tool.'
            : 'RedLoader’s Mods folder, worked out by Alton’s Sons of the Forest mod tool.',
        files: p.files,
        replaces: p.replaces,
        ...(p.owners ? { owners: p.owners } : {}),
        same: p.same,
        skipped: p.skipped,
        missing: p.missing,
        hints: p.hints,
        undo: `Remove it in Games › ${label}: its files move into “${DISABLED_DIR}” and anything it replaced goes back.`,
        ...(p.problem ? { problem: p.problem } : !r.result.ok ? { problem: r.result.message } : {}),
      });
    } else if (route === 'vortex') {
      Object.assign(base, {
        where: 'Vortex',
        why: `Vortex looks after ${g.name}’s mods, so Alton doesn’t change its folder (it would fight Vortex).`,
        files: [d.fileName],
        undo: 'Vortex can take it out again.',
        problem: `Add it in Vortex: open Vortex, go to Mods, and drop the file in (“Show” finds it).`,
      });
    } else if (route === 'minecraft') {
      this.mcPlan(held, undefined);
    } else {
      await this.folderPlan(held);
    }
    this.held.set(base.id, held);
    this.d.log(
      `Install plan for ${base.name} (${g.name}, ${route})${base.problem ? `: ${base.problem}` : ''}`,
    );
    return { ...base };
  }

  private mcPlan(h: Held, choice: string | undefined): void {
    const meta = h.d.meta ?? { loaders: [], gameVersions: [] };
    const choices: InstallChoice[] = this.d.mcProfiles().map((p) => {
      const fit = mcFit(p, meta);
      return { id: p.id, label: `${p.name} (${p.launcher})`, note: fit.note, best: fit.ok };
    });
    const pick =
      choices.find((c) => c.id === choice) ??
      choices.find((c) => c.best && this.d.mcProfiles().find((p) => p.id === c.id)?.current) ??
      choices.find((c) => c.best);
    const prof = this.d.mcProfiles().find((p) => p.id === pick?.id);
    const fits = !!pick?.best;
    const to = prof ? join(prof.modsDir, h.d.fileName) : '';
    Object.assign(h.plan, {
      where: prof ? `${prof.name}’s mods folder (${prof.modsDir})` : 'A Minecraft profile',
      why: prof ? `This profile is ${pick?.note}.` : '',
      files: [h.d.fileName],
      replaces: to && existsSync(to) && !sameFile(h.d.path ?? '', to) ? [h.d.fileName] : [],
      same: to && sameFile(h.d.path ?? '', to) ? [h.d.fileName] : [],
      choices,
      undo: 'Switch it off or take it out any time in Games › Installed mods. A file it replaces is kept in “_alton_backup” in the mods folder.',
      ...(prof ? { chosen: prof.id } : {}),
    });
    h.plan.owners = this.ownersIn(prof?.modsDir ?? '', h.plan.replaces);
    delete h.plan.problem;
    if (prof) this.setOlder(h, prof.modsDir, [h.d.fileName]);
    if (!choices.length)
      h.plan.problem =
        'Alton can’t find a Minecraft profile with a mods folder. Run Minecraft with a mod loader once first.';
    else if (!prof)
      h.plan.problem =
        'None of your Minecraft profiles fits this file. Pick the file made for your Minecraft version and loader.';
    else if (!fits)
      h.plan.problem = `That profile doesn’t fit this file (${pick?.note}). Pick another profile or another file.`;
    else if (h.plan.same.length) h.plan.problem = 'That exact file is already in this profile.';
    h.root = prof?.modsDir;
  }

  private async folderPlan(h: Held): Promise<void> {
    const g = h.game;
    const p = h.plan;
    p.undo = `Anything it replaces is kept in “${DISABLED_DIR}/replaced” in the game’s folder. Switch it off or take it out any time in Games › Installed mods: Alton records every file it adds, so it moves exactly those aside.`;
    if (g.locked) {
      p.problem = 'Xbox protects this game’s files, so mods can’t be added to it.';
      return;
    }
    if (!g.dir || !existsSync(g.dir)) {
      p.problem = 'The game’s folder isn’t there.';
      return;
    }
    const file = h.d.path ?? '';
    const staging = join(this.d.home, 'mod-staging', p.id);
    mkdirSync(staging, { recursive: true });
    h.staging = staging;
    let files: string[] | null;
    if (ARCHIVE.test(file)) {
      files = (await this.d.unpack(file, staging)) ? walk(staging) : null;
      if (!files) {
        p.problem = `Alton couldn’t unpack ${basename(file)} (damaged, password-protected, or too big).`;
        return;
      }
    } else {
      copyFileSync(file, join(staging, basename(file)));
      files = [basename(file)];
    }
    const tops = this.tops(g.dir);
    const fp = planFolder(files, tops);
    h.placements = fp.placements;
    p.skipped = fp.skipped;
    p.files = fp.placements.map((x) => x.to);
    p.hints = files
      .filter((f) => /(^|\/)(readme|read me|install|instructions)[^/]*\.(txt|md)$/i.test(f))
      .slice(0, 3)
      .flatMap((f) => {
        try {
          return [readFileSync(join(staging, f), 'utf8').replace(/\s+/g, ' ').trim().slice(0, 300)];
        } catch {
          return [];
        }
      });
    if (!p.files.length) {
      p.problem =
        'There’s nothing in it Alton can install (only programs or scripts, which it never copies).';
      return;
    }
    const match = matchingTops(fp, tops);
    if (match.length)
      this.setRoot(h, g.dir, `These folders are already in the game: ${match.join(', ')}.`);
    else {
      p.needsFolder = true;
      p.where = `Somewhere in ${g.name}’s folder`;
      p.why = `Alton can’t tell where this mod goes in ${g.name}, so you choose (its readme or mod page usually says).`;
      p.problem = 'Choose the folder first.';
    }
  }

  /** Which mods Alton installed into this folder own these files (switched-off ones aren't
   *  there to be replaced). */
  private ownersIn(root: string, replaces: string[]): Record<string, string> {
    const at = resolve(root).toLowerCase();
    return fileOwners(
      replaces,
      this.records()
        .filter((r) => !r.off && resolve(r.root).toLowerCase() === at)
        .sort((a, b) => b.at - a.at)
        .map((r) => ({ name: r.name, files: r.files.map((f) => f.path) })),
    );
  }

  private tops(dir: string): string[] {
    try {
      return readdirSync(dir).filter((n) => {
        try {
          return statSync(join(dir, n)).isDirectory();
        } catch {
          return false;
        }
      });
    } catch {
      return [];
    }
  }

  private setRoot(h: Held, root: string, why: string): void {
    const p = h.plan;
    h.root = root;
    p.needsFolder = false;
    p.where = root;
    p.why = why;
    p.replaces = (h.placements ?? [])
      .filter(
        (x) =>
          existsSync(join(root, x.to)) &&
          !sameFile(join(h.staging ?? '', x.from), join(root, x.to)),
      )
      .map((x) => x.to);
    p.owners = this.ownersIn(root, p.replaces);
    p.same = (h.placements ?? [])
      .filter((x) => sameFile(join(h.staging ?? '', x.from), join(root, x.to)))
      .map((x) => x.to);
    delete p.problem;
    this.setOlder(
      h,
      root,
      (h.placements ?? []).map((x) => x.to),
    );
    if (p.same.length === p.files.length)
      p.problem = 'Everything in it is already there, exactly the same.';
  }

  /** A Minecraft profile, or (any other game) a folder in the game. */
  async choose(planId: string, choice?: string): Promise<ModInstallPlan> {
    const h = this.held.get(planId);
    if (!h) throw new Error('That plan has gone. Press Install on the download again.');
    if (h.plan.route === 'minecraft') this.mcPlan(h, choice);
    else if (h.plan.route === 'folder' && h.placements) {
      const dir = await this.d.pickFolder(h.root ?? h.game.dir);
      if (!dir) return { ...h.plan };
      if (!insideOrSame(h.game.dir, dir))
        h.plan.problem = `Choose a folder inside ${h.game.name}’s folder (${h.game.dir}).`;
      else if (insideOrSame(join(h.game.dir, DISABLED_DIR), dir))
        h.plan.problem = `Not “${DISABLED_DIR}”: that’s where Alton keeps what it moved aside.`;
      else this.setRoot(h, dir, 'You chose this folder.');
    }
    return { ...h.plan };
  }

  cancel(planId: string): void {
    const h = this.held.get(planId);
    if (!h) return;
    if (h.toolId) this.d.tools()[h.plan.route as 'rdr2' | 'sotf']?.cancel(h.toolId);
    if (h.staging) rmSync(h.staging, { recursive: true, force: true });
    this.held.delete(planId);
  }

  /** Carry out a plan the owner has read. */
  async install(planId: string): Promise<Rdr2Result> {
    const h = this.held.get(planId);
    if (!h)
      return { ok: false, message: 'That plan has gone. Press Install on the download again.' };
    const p = h.plan;
    if (p.problem) return { ok: false, message: p.problem };
    if (p.route === 'vortex') return { ok: false, message: 'Add it in Vortex.' };
    if (p.route === 'rdr2' || p.route === 'sotf') {
      const tool = this.d.tools()[p.route];
      const r =
        tool && h.toolId ? await tool.install(h.toolId) : { ok: false, message: 'Not ready.' };
      if (r.ok) this.held.delete(planId);
      return r;
    }
    const root = h.root;
    if (!root) return { ok: false, message: 'Choose where it goes first.' };
    const game = p.route === 'minecraft' ? root : h.game.dir;
    if (p.route === 'folder') {
      const run = await this.d.running(h.game.dir);
      if (run === null)
        return {
          ok: false,
          message: `Alton couldn’t check whether ${h.game.name} is running, so it stopped. Try again.`,
        };
      if (run) return { ok: false, message: `Close ${h.game.name} first.` };
    }
    const placements =
      p.route === 'minecraft'
        ? [{ from: h.d.path ?? '', to: h.d.fileName }]
        : (h.placements ?? []).map((x) => ({ from: join(h.staging ?? '', x.from), to: x.to }));
    const stamp = this.now();
    const backupRoot =
      p.route === 'minecraft'
        ? join(root, '_alton_backup', String(stamp))
        : join(game, DISABLED_DIR, 'replaced', String(stamp));
    const done: Array<{ path: string; sha256: string }> = [];
    const replaced: ModInstallRecord['replaced'] = [];
    // An update: the older version's own files move aside first (kept, not "replaced": taking
    // the mod out later must never bring the old version back). Changed files stay put.
    const olderMoved: string[] = [];
    let olderKept = 0;
    for (const f of this.olderFiles(
      h,
      root,
      placements.map((x) => x.to),
    )) {
      const from = join(root, f.path);
      const backup = join(backupRoot, 'older version', f.path);
      try {
        if (!inside(root, from) || sha256(from) !== f.sha256 || existsSync(backup)) {
          olderKept++;
          continue;
        }
        mkdirSync(dirname(backup), { recursive: true });
        renameSync(from, backup);
        olderMoved.push(f.path);
      } catch {
        olderKept++;
      }
    }
    // Where the older version had replaced one of the game's own files, and the new version
    // doesn't need that place, the game's file goes back now.
    const restored: ModInstallRecord['replaced'] = [];
    const movedSet = new Set(olderMoved.map((x) => x.toLowerCase()));
    for (const r of this.records())
      if (r.root.toLowerCase() === root.toLowerCase() && r.modId === h.d.modId && !r.off)
        for (const x of r.replaced)
          if (movedSet.has(x.to.toLowerCase()) && existsSync(x.backup)) {
            const to = join(root, x.to);
            try {
              if (!existsSync(to)) {
                renameSync(x.backup, to);
                restored.push(x);
              }
            } catch {
              /* the backup stays tracked */
            }
          }
    try {
      for (const x of placements) {
        const to = join(root, x.to);
        if (
          !inside(root, to) ||
          inside(join(game, DISABLED_DIR), to) ||
          inside(join(root, '_alton_backup'), to)
        )
          throw new Error(`unsafe path ${x.to}`);
        if (sameFile(x.from, to)) continue;
        if (existsSync(to)) {
          const backup = join(backupRoot, x.to);
          mkdirSync(dirname(backup), { recursive: true });
          renameSync(to, backup);
          replaced.push({ to: x.to, backup });
        }
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(x.from, to, constants.COPYFILE_EXCL);
        done.push({ path: x.to, sha256: sha256(to) });
      }
    } catch (e) {
      // Undo: what was copied moves aside (never deleted), what was replaced goes back.
      const aside =
        p.route === 'minecraft'
          ? join(root, '_alton_backup', `failed-${stamp}`)
          : join(game, DISABLED_DIR, 'failed-install', String(stamp));
      for (const f of done) {
        try {
          mkdirSync(dirname(join(aside, f.path)), { recursive: true });
          renameSync(join(root, f.path), join(aside, f.path));
        } catch {
          /* left in place; it's in the log */
        }
      }
      for (const r of restored) {
        try {
          renameSync(join(root, r.to), r.backup);
        } catch {
          /* left in place; it's the game's own file */
        }
      }
      for (const r of [
        ...replaced,
        ...olderMoved.map((o) => ({ to: o, backup: join(backupRoot, 'older version', o) })),
      ]) {
        try {
          renameSync(r.backup, join(root, r.to));
        } catch {
          /* the backup stays where it is */
        }
      }
      const code = (e as NodeJS.ErrnoException)?.code;
      this.d.log(
        `Install of ${p.name} into ${root} failed and was undone: ${e instanceof Error ? e.message : e}`,
      );
      return {
        ok: false,
        message:
          code === 'EPERM' || code === 'EACCES'
            ? `Windows wouldn’t let Alton change files there, so it undid ${p.name}.`
            : `Couldn’t finish installing ${p.name}, so Alton undid it. Is a file in use?`,
      };
    }
    this.addRecord(
      {
        id: p.id,
        gameKey: h.game.key,
        gameName: h.game.name,
        route: p.route,
        name: p.name,
        source: p.source,
        modSource: h.d.source,
        modId: h.d.modId,
        fileId: h.d.fileId,
        version: h.d.version,
        at: stamp,
        root,
        files: done,
        replaced,
        ...(h.d.ref ? { ref: h.d.ref } : {}),
        ...(h.d.meta ? { meta: h.d.meta } : {}),
      },
      [...olderMoved, ...restored.map((x) => x.to)],
    );
    this.cancel(planId);
    this.d.log(
      `Installed ${p.name} into ${root} (${done.length} files, ${replaced.length} replaced and kept)`,
    );
    return {
      ok: true,
      message: `${p.name} is installed (${done.length} file${done.length === 1 ? '' : 's'}${replaced.length ? `, ${replaced.length} older file${replaced.length === 1 ? '' : 's'} kept` : ''}${olderMoved.length ? `, the older version’s ${olderMoved.length} other file${olderMoved.length === 1 ? '' : 's'} moved aside` : ''}${olderKept ? `; ${olderKept} of the older version’s files changed or were in use, so they were left in place` : ''}).`,
    };
  }
}

/** A folder name from a mod's name. */
const safeName = (s: string): string => safeFileName(s, 'mod').slice(0, 60);
