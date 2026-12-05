/** Sons of the Forest mods through RedLoader (see shared/sotf.ts for the layout). Alton reads
 *  the Mods folder and RedLoader's last log, says what each mod does (from its own manifest),
 *  finds what's missing, and switches mods on and off.
 *  Safety: switching off moves a mod's .dll and folder into "Alton switched-off mods" inside the
 *  game folder (never deleted, never overwriting), and only while the game is closed. RedLoader's
 *  own files are never touched. Nothing from a mod is run. Manifests are untrusted text. */
import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Rdr2Result } from '@shared/rdr2';
import {
  SOTF_DOMAIN,
  SOTF_EXE,
  SOTF_OFF_DIR,
  dependentsOf,
  missingDependencies,
  parseManifest,
  parseRedLoaderLog,
  sotfIssues,
  type SotfMod,
  type SotfStatus,
} from '@shared/sotf';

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
const read = (p: string, max = 2_000_000): string => {
  try {
    if (statSync(p).size > max) return '';
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};

export interface SotfDeps {
  candidates(): Promise<Array<{ dir: string; store: SotfStatus['store'] }>>;
  log(line: string): void;
  openExternal(url: string): void;
  running?(exe: string): Promise<boolean>;
}

export class SotfMods {
  constructor(private readonly deps: SotfDeps) {}

  private running(): Promise<boolean> {
    if (this.deps.running) return this.deps.running(SOTF_EXE);
    return new Promise((resolve) =>
      execFile(
        'tasklist',
        ['/FI', `IMAGENAME eq ${SOTF_EXE}`, '/NH'],
        { windowsHide: true, timeout: 10_000 },
        (_e, out) => resolve(/SonsOfTheForest\.exe/i.test(String(out ?? ''))),
      ),
    );
  }

  private async locate(): Promise<{ dir: string; store: SotfStatus['store'] } | null> {
    for (const c of await this.deps.candidates())
      if (c.dir && existsSync(join(c.dir, SOTF_EXE))) return c;
    return null;
  }

  /** The mods in one folder (Mods, or the switched-off folder). */
  private modsIn(dir: string, on: boolean): { mods: SotfMod[]; leftovers: string[] } {
    const names = list(dir);
    const dlls = new Set(
      names.filter((n) => /\.dll$/i.test(n) && !isDir(join(dir, n))).map((n) => n.slice(0, -4)),
    );
    const folders = names.filter((n) => isDir(join(dir, n)));
    const mods: SotfMod[] = [];
    const leftovers: string[] = [];
    for (const base of dlls) {
      const folder = folders.find((f) => f.toLowerCase() === base.toLowerCase());
      const man = folder ? read(join(dir, folder, 'manifest.json'), 200_000) : '';
      mods.push({ ...parseManifest(man, base), on, hasDll: true, file: base });
    }
    for (const f of folders)
      if (
        ![...dlls].some((d) => d.toLowerCase() === f.toLowerCase()) &&
        existsSync(join(dir, f, 'manifest.json'))
      )
        leftovers.push(f);
    return { mods, leftovers };
  }

  private canWrite(mods: string): boolean {
    const probe = join(mods, '.alton-write-check');
    try {
      writeFileSync(probe, 'x');
      rmSync(probe, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  async status(): Promise<SotfStatus> {
    const at = await this.locate();
    if (!at)
      return {
        found: false,
        dir: '',
        store: null,
        running: false,
        loader: false,
        mods: [],
        missing: [],
        leftovers: [],
        lastStart: 0,
        canWrite: false,
      };
    const modsDir = join(at.dir, 'Mods');
    const on = this.modsIn(modsDir, true);
    const off = this.modsIn(join(at.dir, SOTF_OFF_DIR), false);
    const mods = [...on.mods, ...off.mods].sort((a, b) => a.name.localeCompare(b.name));
    const loaderDir = list(at.dir).find((n) => n.toLowerCase() === '_redloader');
    const logPath = loaderDir ? join(at.dir, loaderDir, 'Latest.log') : '';
    let lastStart = 0;
    try {
      lastStart = logPath ? statSync(logPath).mtimeMs : 0;
    } catch {
      /* never started with RedLoader */
    }
    return {
      found: true,
      dir: at.dir,
      store: at.store,
      running: await this.running(),
      loader: !!loaderDir && existsSync(join(at.dir, 'version.dll')),
      mods,
      missing: missingDependencies(mods, logPath ? parseRedLoaderLog(read(logPath)) : []),
      leftovers: on.leftovers,
      lastStart,
      canWrite: isDir(modsDir) && this.canWrite(modsDir),
    };
  }

  /** Switch a mod on or off by moving its .dll and folder (never deleting or overwriting). */
  async toggle(id: string, turnOn: boolean): Promise<Rdr2Result> {
    const s = await this.status();
    if (!s.found) return { ok: false, message: 'I can’t find Sons of the Forest.' };
    if (s.running)
      return { ok: false, message: 'Close Sons of the Forest first, then press again.' };
    const mod = s.mods.find((m) => m.id === id && m.on !== turnOn);
    if (!mod) return { ok: false, message: 'That mod isn’t there any more. Press Check again.' };
    const from = join(s.dir, turnOn ? SOTF_OFF_DIR : 'Mods');
    const to = join(s.dir, turnOn ? 'Mods' : SOTF_OFF_DIR);
    const folder = list(from).find(
      (n) => n.toLowerCase() === mod.file.toLowerCase() && isDir(join(from, n)),
    );
    const moves: Array<[string, string]> = [[`${mod.file}.dll`, `${mod.file}.dll`]];
    if (folder) moves.push([folder, folder]);
    for (const [, b] of moves)
      if (existsSync(join(to, b)))
        return {
          ok: false,
          message: `There’s already a “${b}” in ${turnOn ? 'Mods' : SOTF_OFF_DIR}, so nothing was moved. Sort that out by hand first.`,
        };
    try {
      mkdirSync(to, { recursive: true });
      const done: Array<[string, string]> = [];
      try {
        for (const [a, b] of moves) {
          renameSync(join(from, a), join(to, b));
          done.push([a, b]);
        }
      } catch (e) {
        for (const [a, b] of done.reverse()) renameSync(join(to, b), join(from, a));
        throw e;
      }
    } catch {
      return {
        ok: false,
        message: 'Windows wouldn’t let Alton move that mod (the folder may need admin rights).',
      };
    }
    this.deps.log(`Sons of the Forest: switched ${turnOn ? 'on' : 'off'} ${mod.name}`);
    const needs = turnOn
      ? []
      : dependentsOf(
          s.mods.filter((m) => m.id !== id),
          id,
        );
    return {
      ok: true,
      message: turnOn
        ? `${mod.name} is switched on. It loads next time you start the game.`
        : `${mod.name} is switched off (moved to “${SOTF_OFF_DIR}”, nothing deleted).${needs.length ? ` ${needs.join(', ')} needed it and won’t work now.` : ''}`,
    };
  }

  /** Open a search for a mod: sotf-mods.com (where most are), or Nexus for RedLoader. */
  find(name: string): Rdr2Result {
    const q = name
      .replace(/[^\w .-]/g, '')
      .trim()
      .slice(0, 60);
    if (!q) return { ok: false, message: 'Nothing to look for.' };
    this.deps.openExternal(
      q.toLowerCase() === 'redloader'
        ? `https://www.nexusmods.com/games/${SOTF_DOMAIN}/mods?keyword=${encodeURIComponent(q)}`
        : `https://sotf-mods.com/search?q=${encodeURIComponent(q)}`,
    );
    return {
      ok: true,
      message: `Opened a search for “${q}”. Easiest: paste its page link into “Set up a list” below, and Alton installs it once you’ve downloaded it.`,
    };
  }

  /** A mod's own web page (from its manifest; only Nexus, GitHub or sotf-mods.com). */
  async openPage(id: string): Promise<Rdr2Result> {
    const m = (await this.status()).mods.find((x) => x.id === id);
    if (!m?.url) return { ok: false, message: 'That mod doesn’t list a web page.' };
    this.deps.openExternal(m.url);
    return { ok: true, message: `Opened ${m.name}’s page.` };
  }

  /** What Alton's chat sees (read-only). */
  async tool(): Promise<unknown> {
    const s = await this.status();
    if (!s.found)
      return { found: false, note: 'Sons of the Forest isn’t installed (looked in Steam).' };
    return {
      found: true,
      loader: s.loader ? 'RedLoader is installed' : 'RedLoader is missing',
      running: s.running,
      mods: s.mods.map((m) => ({
        name: m.name,
        version: m.version,
        author: m.author,
        on: m.on,
        library: /library/i.test(m.type) || undefined,
        needs: m.dependencies.length ? m.dependencies : undefined,
        does: m.description,
      })),
      problems: sotfIssues(s)
        .filter((i) => i.level !== 'ok')
        .map((i) => i.text),
      howToChange: 'Games › Sons of the Forest switches mods on/off and finds missing ones.',
    };
  }
}
