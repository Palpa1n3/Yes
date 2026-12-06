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
} from '@shared/mod-install';
import type { ModDownload } from '@shared/mod-downloads';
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
      const j = JSON.parse(readFileSync(this.recordsFile, 'utf8')) as unknown;
      return Array.isArray(j) ? (j as ModInstallRecord[]) : [];
    } catch {
      return [];
    }
  }

  private addRecord(r: ModInstallRecord): void {
    const list = [r, ...this.records()].slice(0, 2000);
    writeFileSync(`${this.recordsFile}.tmp`, JSON.stringify(list));
    renameSync(`${this.recordsFile}.tmp`, this.recordsFile);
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
      undo: 'Switch it off any time in Games › Minecraft mods. A file it replaces is kept in “_alton_backup” in the mods folder.',
      ...(prof ? { chosen: prof.id } : {}),
    });
    delete h.plan.problem;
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
    p.undo = `Anything it replaces is kept in “${DISABLED_DIR}/replaced” in the game’s folder. Alton records every file it adds, so it can take the mod out exactly (an Installed mods list for that is coming next).`;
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
    p.same = (h.placements ?? [])
      .filter((x) => sameFile(join(h.staging ?? '', x.from), join(root, x.to)))
      .map((x) => x.to);
    delete p.problem;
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
      for (const r of replaced) {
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
    this.addRecord({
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
    });
    this.cancel(planId);
    this.d.log(
      `Installed ${p.name} into ${root} (${done.length} files, ${replaced.length} replaced and kept)`,
    );
    return {
      ok: true,
      message: `${p.name} is installed (${done.length} file${done.length === 1 ? '' : 's'}${replaced.length ? `, ${replaced.length} older file${replaced.length === 1 ? '' : 's'} kept` : ''}).`,
    };
  }
}
