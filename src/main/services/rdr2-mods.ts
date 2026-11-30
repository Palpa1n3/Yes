/** Red Dead Redemption 2 mods (see shared/rdr2.ts for how RDR2 modding works). Reads the game
 *  folder; switches mods off and on by MOVING them between the game folder and "Alton disabled
 *  mods" (never deleting, never overwriting), only while the game is closed. Never runs
 *  installers or anything from a mod. */
import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { runElevated } from './light-priority';
import {
  DISABLED_DIR,
  ONLINE_DIR,
  ONLINE_MANIFEST,
  RDR2_EXE,
  classifyRoot,
  onlineMoves,
  parseInstallXml,
  safeName,
  summarise,
  LML_SPECIAL,
  type Rdr2Mod,
  type Rdr2Result,
  type Rdr2Status,
  NO_WRITE,
} from '@shared/rdr2';

export interface Rdr2Deps {
  /** Folders where the game might be, best first, with the store each came from. */
  candidates(): Promise<Array<{ dir: string; store: Rdr2Status['store'] }>>;
  running(): Promise<boolean>;
  log(line: string): void;
  /** Run a PowerShell script as administrator (one Windows prompt). */
  elevated?(script: string): Promise<void>;
  /** The signed-in Windows account's SID. */
  userSid?(): Promise<string | null>;
  /** Can this account change files in the folder (replaceable in tests). */
  canWrite?(dir: string): boolean;
}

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
/** Can this account create files in the folder? (A tiny probe file, removed straight away.) */
export function canWrite(dir: string): boolean {
  const probe = join(dir, `.alton-write-check-${process.pid}`);
  try {
    writeFileSync(probe, '');
    rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

const mtime = (p: string): number => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

export class Rdr2Mods {
  constructor(private readonly deps: Rdr2Deps) {}

  private async locate(): Promise<{ dir: string; store: Rdr2Status['store'] } | null> {
    for (const c of await this.deps.candidates())
      if (c.dir && existsSync(join(c.dir, RDR2_EXE))) return c;
    return null;
  }

  async status(): Promise<Rdr2Status> {
    const at = await this.locate();
    const empty: Rdr2Status = {
      found: false,
      dir: '',
      store: null,
      running: false,
      scriptHook: false,
      asiLoader: false,
      lml: false,
      scriptHookOutdated: false,
      onlineReady: false,
      writable: false,
      mods: [],
    };
    if (!at) return empty;
    const dir = at.dir;
    const off = join(dir, DISABLED_DIR);
    const rootFiles = list(dir).filter((f) => !isDir(join(dir, f)));
    const mods: Rdr2Mod[] = [
      ...classifyRoot(rootFiles, true),
      ...classifyRoot(
        list(off).filter((f) => !isDir(join(off, f))),
        false,
      ),
      ...classifyRoot(
        list(join(off, ONLINE_DIR)).filter((f) => f !== ONLINE_MANIFEST),
        false,
      ),
      ...this.lmlMods(join(dir, 'lml'), true),
      ...this.lmlMods(join(off, 'lml'), false),
    ];
    const hook = join(dir, 'ScriptHookRDR2.dll');
    const sh = existsSync(hook);
    return {
      found: true,
      dir,
      store: at.store,
      running: await this.deps.running(),
      ...summarise(mods, isDir(join(dir, 'lml'))),
      // A little slack: copying both at once can leave seconds between them.
      scriptHookOutdated: sh && mtime(join(dir, RDR2_EXE)) > mtime(hook) + 60_000,
      onlineReady: existsSync(join(off, ONLINE_DIR, ONLINE_MANIFEST)),
      writable: (this.deps.canWrite ?? canWrite)(dir),
      mods: mods.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)),
    };
  }

  private lmlMods(root: string, enabled: boolean): Rdr2Mod[] {
    return list(root)
      .filter((f) => isDir(join(root, f)) && safeName(f))
      .map((f) => {
        let info: ReturnType<typeof parseInstallXml> = {};
        try {
          const x = join(root, f, 'install.xml');
          if (existsSync(x)) info = parseInstallXml(readFileSync(x, 'utf8').slice(0, 20_000));
        } catch {
          /* unreadable: just the folder name */
        }
        return {
          id: `lml:${f}`,
          kind: 'lml' as const,
          name: info.name ?? f,
          file: f,
          enabled,
          ...(LML_SPECIAL[f.toLowerCase()] ? { about: LML_SPECIAL[f.toLowerCase()] } : {}),
          ...(info.author ? { author: info.author } : {}),
          ...(info.version ? { version: info.version } : {}),
        };
      });
  }

  /** Where a mod lives when on, and when off. */
  private places(dir: string, m: Rdr2Mod): { on: string; off: string } {
    const off = join(dir, DISABLED_DIR);
    return m.kind === 'lml'
      ? { on: join(dir, 'lml', m.file), off: join(off, 'lml', m.file) }
      : { on: join(dir, m.file), off: join(off, m.file) };
  }

  private async ready(): Promise<{ s: Rdr2Status } | Rdr2Result> {
    const s = await this.status();
    if (!s.found) return { ok: false, message: 'I can’t find Red Dead Redemption 2.' };
    if (s.running)
      return { ok: false, message: 'Close Red Dead Redemption 2 first, then try again.' };
    if (!s.writable) return { ok: false, message: NO_WRITE };
    return { s };
  }

  /** Switch one mod (or loader piece) on or off by moving it. */
  async toggle(id: string, on: boolean): Promise<Rdr2Result> {
    const r = await this.ready();
    if (!('s' in r)) return r;
    if (r.s.onlineReady)
      return { ok: false, message: 'Mods are off for Online. Use “Mods back on” first.' };
    const m = r.s.mods.find((x) => x.id === id && safeName(x.file));
    if (!m) return { ok: false, message: 'I can’t find that mod any more.' };
    if (m.enabled === on)
      return { ok: true, message: `${m.name} is already ${on ? 'on' : 'off'}.` };
    const p = this.places(r.s.dir, m);
    const from = on ? p.off : p.on;
    const to = on ? p.on : p.off;
    if (existsSync(to))
      return {
        ok: false,
        message: `There’s already a “${m.file}” where it would go, so I left both alone.`,
      };
    try {
      mkdirSync(join(to, '..'), { recursive: true });
      renameSync(from, to);
    } catch {
      return { ok: false, message: `I couldn’t move ${m.name}. Is a file in use?` };
    }
    this.deps.log(`RDR2 mod ${on ? 'switched on' : 'switched off'}: ${m.file}`);
    return { ok: true, message: `${m.name} is ${on ? 'on' : 'off'}.` };
  }

  /** Before Red Dead Online: move every loader piece and script out, and note exactly what. */
  async readyForOnline(): Promise<Rdr2Result> {
    const r = await this.ready();
    if (!('s' in r)) return r;
    if (r.s.onlineReady) return { ok: true, message: 'Mods are already off for Online.' };
    const dir = r.s.dir;
    const dest = join(dir, DISABLED_DIR, ONLINE_DIR);
    const moves = onlineMoves(r.s.mods).filter((m) => safeName(m.file));
    if (!moves.length)
      return { ok: true, message: 'Nothing to switch off: no mod loaders are on.' };
    if (moves.some((m) => existsSync(join(dest, m.file))))
      return { ok: false, message: 'Some files are already in the Online folder, so I stopped.' };
    mkdirSync(dest, { recursive: true });
    const moved: string[] = [];
    for (const m of moves) {
      try {
        renameSync(join(dir, m.file), join(dest, m.file));
        moved.push(m.file);
      } catch {
        // Put back what already moved, so the game is never half-modded.
        for (const f of moved) {
          try {
            renameSync(join(dest, f), join(dir, f));
          } catch {
            /* left in the Online folder; "Mods back on" can still restore it */
          }
        }
        return {
          ok: false,
          message: `I couldn’t move ${m.file}. Is the game or a launcher using it?`,
        };
      }
    }
    writeFileSync(join(dest, ONLINE_MANIFEST), JSON.stringify({ at: Date.now(), files: moved }));
    this.deps.log(`RDR2 ready for Online: moved ${moved.join(', ')}`);
    return {
      ok: true,
      message: `Ready for Online: ${moved.length} mod file${moved.length === 1 ? '' : 's'} moved out. Use “Mods back on” when you’re back in Story Mode.`,
    };
  }

  /** After Online: put back exactly what "Ready for Online" moved. */
  async modsBackOn(): Promise<Rdr2Result> {
    const r = await this.ready();
    if (!('s' in r)) return r;
    const dir = r.s.dir;
    const dest = join(dir, DISABLED_DIR, ONLINE_DIR);
    const manifest = join(dest, ONLINE_MANIFEST);
    if (!existsSync(manifest)) return { ok: true, message: 'Mods aren’t off for Online.' };
    let files: string[];
    try {
      const j = JSON.parse(readFileSync(manifest, 'utf8')) as { files?: unknown };
      files = Array.isArray(j.files)
        ? j.files.filter((f): f is string => typeof f === 'string' && safeName(f))
        : [];
    } catch {
      return {
        ok: false,
        message: 'I couldn’t read the list of what was moved, so I left it all as it is.',
      };
    }
    const blocked = files.filter((f) => existsSync(join(dir, f)));
    if (blocked.length)
      return {
        ok: false,
        message: `${blocked.join(', ')} ${blocked.length === 1 ? 'is' : 'are'} already back in the game folder, so I left everything alone.`,
      };
    let back = 0;
    for (const f of files) {
      try {
        if (existsSync(join(dest, f))) {
          renameSync(join(dest, f), join(dir, f));
          back++;
        }
      } catch {
        return { ok: false, message: `I couldn’t move ${f} back. Is a file in use?` };
      }
    }
    // The note goes too, renamed rather than deleted (nothing is ever deleted here).
    renameSync(manifest, join(dest, `restored-${Date.now()}.json`));
    this.deps.log(`RDR2 mods back on: ${back} files`);
    return { ok: true, message: `Mods back on: ${back} file${back === 1 ? '' : 's'} put back.` };
  }

  /** One Windows administrator prompt that lets the signed-in account change files in the RDR2
   *  folder (and only that folder). Nothing else about the folder or the PC changes. */
  async allowWrites(): Promise<Rdr2Result> {
    const s = await this.status();
    if (!s.found) return { ok: false, message: 'I can’t find Red Dead Redemption 2.' };
    if (s.writable) return { ok: true, message: 'Alton can already manage mods there.' };
    if (!existsSync(join(s.dir, RDR2_EXE)))
      return { ok: false, message: 'That isn’t the RDR2 folder.' };
    const sid = await (this.deps.userSid ?? currentSid)();
    if (!sid || !/^S-1-5-21-[\d-]+$/.test(sid))
      return { ok: false, message: 'I couldn’t tell which Windows account you’re signed in as.' };
    const dir = s.dir.replace(/'/g, "''");
    const script = [
      "$ErrorActionPreference = 'Stop'",
      `& icacls.exe '${dir}' /grant '*${sid}:(OI)(CI)M' /C /Q`,
      'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    ].join('; ');
    try {
      await (this.deps.elevated ?? runElevated)(script);
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : 'Windows didn’t make the change.',
      };
    }
    this.deps.log(
      `RDR2: your account can now change files in ${s.dir} (granted at the Windows prompt)`,
    );
    return (this.deps.canWrite ?? canWrite)(s.dir)
      ? { ok: true, message: 'Done: Alton can now install and switch mods in your RDR2 folder.' }
      : {
          ok: false,
          message:
            'Windows said yes, but the folder still can’t be changed. Is it on a read-only drive?',
        };
  }
}

/* ── Windows lookups ───────────────────────────────────────────────────────────────────── */

const run = (file: string, args: string[]): Promise<string> =>
  new Promise((resolve) =>
    execFile(file, args, { windowsHide: true, timeout: 8000 }, (_e, out) =>
      resolve(String(out ?? '')),
    ),
  );

/** The Rockstar Games Launcher's install folder for RDR2, from the registry. */
export async function rockstarDir(): Promise<string | null> {
  for (const key of [
    'HKLM\\SOFTWARE\\WOW6432Node\\Rockstar Games\\Red Dead Redemption 2',
    'HKLM\\SOFTWARE\\Rockstar Games\\Red Dead Redemption 2',
  ]) {
    const m = /InstallFolder\s+REG_SZ\s+(.+)/i.exec(
      await run('reg.exe', ['query', key, '/v', 'InstallFolder']),
    );
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

export const rdr2Running = async (): Promise<boolean> =>
  /RDR2\.exe/i.test(await run('tasklist', ['/FI', `IMAGENAME eq ${RDR2_EXE}`, '/NH']));

/** The signed-in account's SID (so the permission goes to you, not whoever approves the prompt). */
export const currentSid = async (): Promise<string | null> =>
  /S-1-5-21-[\d-]+/.exec(
    await run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    ]),
  )?.[0] ?? null;
