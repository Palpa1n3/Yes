/** Clean Mods (Stage J): scan a game folder, then move chosen mod files to quarantine and back.
 *  Nothing is ever deleted: files are moved (a copy that is checked, then the original removed,
 *  only when quarantine is on another drive). Every request is checked again here, whatever the
 *  screen sent: the file must be inside the game folder, not a link, still sorted as a mod or
 *  likely mod, and the game must not be running. */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  constants,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  classify,
  emptyCounts,
  isCleanSupported,
  isMovable,
  type CleanFile,
  type CleanPrepared as Prepared,
  type CleanResult,
  type CleanScan,
  type FileKind,
  type QuarantineBatch,
} from '@shared/clean-mods';

export interface CleanDeps {
  /** Where quarantine lives (Alton's own data folder). */
  home: string;
  game(key: string): { key: string; name: string; dir: string } | undefined;
  /** Files Alton installed for this game (absolute paths). */
  recorded(gameKey: string): string[];
  /** Is anything running from inside this folder? null = couldn't tell. */
  running(dir: string): Promise<boolean | null>;
  now?: () => number;
}

export type { CleanResult, CleanPrepared as Prepared } from '@shared/clean-mods';

const MAX_SCAN = 300_000;
export const MAX_MOVE = 20_000;
const TOKEN_MS = 5 * 60_000;

const fwd = (p: string): string => p.split(sep).join('/');

/** Moves a file: rename, or (another drive) a checked copy and then the original removed. */
function moveFile(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  try {
    renameSync(from, to);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'EXDEV' && code !== 'EPERM' && code !== 'EACCES') throw e;
    copyFileSync(from, to, constants.COPYFILE_EXCL);
    if (lstatSync(to).size !== lstatSync(from).size) {
      rmSync(to, { force: true });
      throw new Error('The copy didn’t match the original, so nothing was moved.', { cause: e });
    }
    rmSync(from, { force: true });
  }
}

export class CleanMods {
  private pending: { token: string; key: string; paths: string[]; until: number } | null = null;
  constructor(private readonly d: CleanDeps) {}

  private now(): number {
    return (this.d.now ?? Date.now)();
  }
  private root(): string {
    return join(this.d.home, 'clean-mods');
  }

  /** Every file in the game folder, sorted. Links and junctions are never followed. */
  async scan(key: string): Promise<CleanScan> {
    const g = this.d.game(key);
    const base = { gameKey: key, gameName: g?.name ?? '', dir: g?.dir ?? '' };
    const none = (message: string, supported = false): CleanScan => ({
      ok: false,
      message,
      ...base,
      files: [],
      counts: emptyCounts(),
      truncated: false,
      supported,
    });
    if (!g) return none('That game isn’t in your library.');
    if (!isCleanSupported(g.name))
      return none(
        `Clean Mods doesn’t know ${g.name}’s folder layout yet, so it won’t guess. Nothing was touched.`,
      );
    if (!existsSync(g.dir)) return none('The game’s folder isn’t there.', true);
    const recorded = new Set(
      this.d
        .recorded(key)
        .map((p) => fwd(relative(g.dir, p)).toLowerCase())
        .filter((p) => p && !p.startsWith('..')),
    );
    const files: CleanFile[] = [];
    const counts = emptyCounts();
    let truncated = false;
    const stack = [g.dir];
    while (stack.length) {
      const dir = stack.pop() as string;
      let names: import('node:fs').Dirent[];
      try {
        names = readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const n of names) {
        const full = join(dir, n.name);
        if (n.isSymbolicLink()) continue;
        if (n.isDirectory()) {
          stack.push(full);
          continue;
        }
        if (!n.isFile()) continue;
        if (files.length >= MAX_SCAN) {
          truncated = true;
          break;
        }
        const rel = fwd(relative(g.dir, full));
        const c = classify(g.name, rel, recorded);
        let size = 0;
        try {
          size = lstatSync(full).size;
        } catch {
          /* gone since */
        }
        counts[c.kind]++;
        files.push({ path: rel, size, kind: c.kind, why: c.why });
      }
      if (truncated) break;
      // Let the app breathe on big folders.
      if (files.length % 5000 < 50) await new Promise((r) => setImmediate(r));
    }
    files.sort((a, b) => a.path.localeCompare(b.path));
    const movable = counts.mod + counts.likely;
    return {
      ok: true,
      message: `${files.length.toLocaleString('en-GB')} files: ${movable.toLocaleString('en-GB')} look like mods, ${counts.unknown.toLocaleString('en-GB')} unknown (left alone), ${counts.game.toLocaleString('en-GB')} game files and ${counts.yours.toLocaleString('en-GB')} of your data (protected).${truncated ? ' The folder is huge, so only part of it was looked at.' : ''}`,
      ...base,
      files,
      counts,
      truncated,
      supported: true,
    };
  }

  /** A path from the screen, made safe: inside the game folder, a real file (not a link), and
   *  still sorted as something that can be moved. */
  private check(
    g: { name: string; dir: string },
    rel: unknown,
    recorded: Set<string>,
  ): { path: string; abs: string; size: number; kind: FileKind } | string {
    if (typeof rel !== 'string' || !rel || rel.length > 400) return 'a bad path';
    const clean = rel.replace(/\\/g, '/');
    if (
      clean.startsWith('/') ||
      /^[a-z]:/i.test(clean) ||
      clean.split('/').some((s) => s === '..' || s === '')
    )
      return clean;
    const abs = resolve(g.dir, clean);
    if (!abs.startsWith(resolve(g.dir) + sep)) return clean;
    let st;
    try {
      st = lstatSync(abs);
      if (!st.isFile()) return clean;
      const real = realpathSync(abs).toLowerCase();
      if (!real.startsWith(realpathSync(g.dir).toLowerCase() + sep)) return clean;
    } catch {
      return clean;
    }
    const c = classify(g.name, clean, recorded);
    if (!isMovable(c.kind)) return clean;
    return { path: clean, abs, size: st.size, kind: c.kind };
  }

  private recordedSet(key: string, dir: string): Set<string> {
    return new Set(
      this.d
        .recorded(key)
        .map((p) => fwd(relative(dir, p)).toLowerCase())
        .filter((p) => p && !p.startsWith('..')),
    );
  }

  /** First confirmation: what exactly would be moved. Moves nothing. */
  async prepare(key: string, paths: unknown): Promise<Prepared> {
    const g = this.d.game(key);
    const fail = (message: string): Prepared => ({ ok: false, message, files: [] });
    if (!g || !isCleanSupported(g.name)) return fail('That game can’t be cleaned here.');
    if (!Array.isArray(paths) || !paths.length) return fail('Tick some files first.');
    if (paths.length > MAX_MOVE)
      return fail(
        `That’s more than ${MAX_MOVE.toLocaleString('en-GB')} files at once. Do it in parts.`,
      );
    const rec = this.recordedSet(key, g.dir);
    const ok: Array<{ path: string; abs: string; size: number; kind: FileKind }> = [];
    const bad: string[] = [];
    for (const p of [...new Set(paths)]) {
      const c = this.check(g, p, rec);
      if (typeof c === 'string') bad.push(c);
      else ok.push(c);
    }
    if (bad.length)
      return fail(
        `${bad.length} of those can’t be moved (they’re protected, missing or not inside the game folder), so nothing was prepared. For example: ${bad.slice(0, 3).join(', ')}.`,
      );
    const run = await this.d.running(g.dir);
    if (run !== false)
      return fail(
        run
          ? `${g.name} is running. Close it first, then try again.`
          : `Alton couldn’t check whether ${g.name} is running, so it stopped. Try again.`,
      );
    const token = randomBytes(16).toString('hex');
    this.pending = {
      token,
      key,
      paths: ok.map((f) => f.path).sort(),
      until: this.now() + TOKEN_MS,
    };
    const total = ok.reduce((n, f) => n + f.size, 0);
    return {
      ok: true,
      message: `${ok.length.toLocaleString('en-GB')} file${ok.length === 1 ? '' : 's'} (${(total / 1024 ** 2).toFixed(1)} MB) would be moved to quarantine. Nothing is deleted, and you can put them back.`,
      token,
      gameName: g.name,
      files: ok.map((f) => ({ path: f.path, size: f.size, kind: f.kind })),
      totalMB: total / 1024 ** 2,
    };
  }

  /** Second confirmation: the token from the first, and the game's name typed out. */
  async quarantine(
    token: unknown,
    typed: unknown,
  ): Promise<CleanResult & { batch?: QuarantineBatch }> {
    const p = this.pending;
    if (!p || typeof token !== 'string' || token !== p.token || this.now() > p.until) {
      this.pending = null;
      return { ok: false, message: 'That took too long, or wasn’t prepared. Start again.' };
    }
    const g = this.d.game(p.key);
    if (!g) return { ok: false, message: 'That game isn’t in your library any more.' };
    if (typeof typed !== 'string' || typed.trim().toLowerCase() !== g.name.trim().toLowerCase())
      return { ok: false, message: `Type the game’s name exactly (${g.name}) to go ahead.` };
    this.pending = null;
    const run = await this.d.running(g.dir);
    if (run !== false)
      return {
        ok: false,
        message: run
          ? `${g.name} is running. Close it first, then try again.`
          : `Alton couldn’t check whether ${g.name} is running, so it stopped. Try again.`,
      };
    const rec = this.recordedSet(g.key, g.dir);
    const files: Array<{ path: string; abs: string; size: number }> = [];
    for (const rel of p.paths) {
      const c = this.check(g, rel, rec);
      if (typeof c === 'string')
        return {
          ok: false,
          message: `${c} changed since you checked, so nothing was moved. Scan again.`,
        };
      files.push(c);
    }
    const id = `${new Date(this.now()).toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
    const dir = join(this.root(), id);
    const batch: QuarantineBatch = {
      id,
      at: this.now(),
      gameKey: g.key,
      gameName: g.name,
      dir: g.dir,
      files: [],
    };
    // The plan is written first, so a crash halfway can still be put right.
    this.saveBatch(dir, { ...batch, files: files.map((f) => ({ path: f.path, size: f.size })) });
    const failed: string[] = [];
    for (const f of files) {
      try {
        moveFile(f.abs, join(dir, 'files', ...f.path.split('/')));
        batch.files.push({ path: f.path, size: f.size });
      } catch {
        failed.push(f.path);
      }
    }
    this.saveBatch(dir, batch);
    return {
      ok: batch.files.length > 0,
      message: `Moved ${batch.files.length.toLocaleString('en-GB')} file${batch.files.length === 1 ? '' : 's'} to quarantine.${failed.length ? ` ${failed.length} couldn’t be moved and were left where they are (for example ${failed[0]}).` : ''} You can put them back from History.`,
      batch,
    };
  }

  private saveBatch(dir: string, b: QuarantineBatch): void {
    mkdirSync(dir, { recursive: true });
    const f = join(dir, 'manifest.json');
    writeFileSync(`${f}.tmp`, JSON.stringify(b, null, 1));
    renameSync(`${f}.tmp`, f);
  }

  /** Quarantine batches, newest first. */
  history(): QuarantineBatch[] {
    const root = this.root();
    if (!existsSync(root)) return [];
    const out: QuarantineBatch[] = [];
    for (const n of readdirSync(root)) {
      try {
        const b = JSON.parse(
          readFileSync(join(root, n, 'manifest.json'), 'utf8'),
        ) as QuarantineBatch;
        if (b && typeof b.id === 'string' && Array.isArray(b.files)) out.push(b);
      } catch {
        /* not a batch */
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }

  /** Puts a batch back. Never overwrites: a file whose place is taken stays in quarantine. */
  async restore(id: unknown): Promise<CleanResult> {
    const b = this.history().find((x) => x.id === id);
    if (!b) return { ok: false, message: 'That batch isn’t in the history.' };
    const g = this.d.game(b.gameKey);
    const dir = g?.dir ?? b.dir;
    if (!existsSync(dir)) return { ok: false, message: 'The game’s folder isn’t there.' };
    const run = await this.d.running(dir);
    if (run !== false)
      return {
        ok: false,
        message: run
          ? `${b.gameName} is running. Close it first, then try again.`
          : `Alton couldn’t check whether ${b.gameName} is running, so it stopped. Try again.`,
      };
    const qdir = join(this.root(), b.id);
    let back = 0;
    const kept: string[] = [];
    for (const f of b.files) {
      const parts = f.path.split('/');
      if (parts.some((s) => s === '..' || s === '' || /^[a-z]:/i.test(s))) continue;
      const from = join(qdir, 'files', ...parts);
      const to = join(dir, ...parts);
      if (!existsSync(from)) continue;
      if (existsSync(to)) {
        kept.push(f.path);
        continue;
      }
      try {
        moveFile(from, to);
        back++;
      } catch {
        kept.push(f.path);
      }
    }
    this.saveBatch(qdir, {
      ...b,
      restoredAt: this.now(),
      ...(kept.length ? { notRestored: kept } : {}),
    });
    return {
      ok: back > 0 || !b.files.length,
      message: `Put ${back.toLocaleString('en-GB')} file${back === 1 ? '' : 's'} back.${kept.length ? ` ${kept.length} stayed in quarantine because something is already there (for example ${kept[0]}).` : ''}`,
    };
  }
}
