/** Games › Library (Stage G): the IPC for the game library, its search source and start-up scan. */
import { updateLine, updatedToWarn, type Warned } from '@shared/game-updates';
import { app, dialog, shell } from 'electron';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { IPC } from '@shared/ipc';
import { STORE_LABEL, type RegRecord } from '@shared/game-library';
import type { MainContext } from '../context';
import { GameLibrary } from '../services/game-library';
import { steamPath } from './games';
import { emit, handle } from './handle';

/** PowerShell that lists each key's subkeys and values as UTF-8 JSON (reg.exe would mangle
 *  names like "Plants vs. Zombies™"). Keys come only from this file, never from outside. */
export function regScript(keys: string[]): string {
  const list = keys.map((k) => `'${k.replace(/^(HKLM|HKCU)\\/, '$1:\\').replace(/'/g, "''")}'`);
  return [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    `$keys = @(${list.join(',')})`,
    '$res = @{}',
    '$i = 0',
    'foreach ($k in $keys) {',
    '  $rows = @()',
    '  if (Test-Path $k) {',
    '    foreach ($sub in Get-ChildItem $k -ErrorAction SilentlyContinue) {',
    '      $v = @{}',
    '      $p = Get-ItemProperty $sub.PSPath -ErrorAction SilentlyContinue',
    '      if ($p) { foreach ($n in $p.PSObject.Properties) { if ($n.Name -notlike "PS*") { $v[$n.Name.ToLower()] = [string]$n.Value } } }',
    '      $rows += ,@{ key = $sub.Name; values = $v }',
    '    }',
    '  }',
    '  $res["$i"] = $rows',
    '  $i++',
    '}',
    'ConvertTo-Json -InputObject $res -Depth 4 -Compress',
  ].join('\n');
}

/** Turns the script's JSON back into one list of records per key. */
export function parseRegJson(text: string, count: number): RegRecord[][] {
  const j = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  return Array.from({ length: count }, (_, i) => {
    const rows = j[String(i)];
    const list = Array.isArray(rows) ? rows : rows ? [rows] : [];
    return list.flatMap((r) => {
      const o = r as { key?: unknown; values?: unknown };
      if (typeof o?.key !== 'string' || !o.values || typeof o.values !== 'object') return [];
      const values: Record<string, string> = {};
      for (const [k, v] of Object.entries(o.values as Record<string, unknown>))
        values[k.toLowerCase()] = String(v ?? '');
      return [{ key: o.key, values }];
    });
  });
}

export const readRegistry = (keys: string[]): Promise<RegRecord[][]> =>
  new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        Buffer.from(regScript(keys), 'utf16le').toString('base64'),
      ],
      { windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 },
      (err, out) => {
        if (err) return reject(err);
        try {
          resolve(parseRegJson(String(out), keys.length));
        } catch (e) {
          reject(e as Error);
        }
      },
    ),
  );

const fixedDrives = (): string[] =>
  'CDEFGHIJKLMNOPQRSTUVWXYZ'
    .split('')
    .map((l) => `${l}:\\`)
    .filter((d) => {
      try {
        return existsSync(d);
      } catch {
        return false;
      }
    });

export function registerLibraryIpc(ctx: MainContext): GameLibrary {
  const pf = process.env.ProgramFiles ?? 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const pd = process.env.ProgramData ?? 'C:\\ProgramData';
  const lib = new GameLibrary({
    file: join(app.getPath('userData'), 'game-library.json'),
    fs: {
      exists: existsSync,
      isDir: (p) => {
        try {
          return statSync(p).isDirectory();
        } catch {
          return false;
        }
      },
      readdir: (p) => readdirSync(p),
      read: (p) => readFileSync(p),
      write: (p, t) => {
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, t);
      },
    },
    steamPath,
    epicDir: join(pd, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests'),
    reg: readRegistry,
    drives: fixedDrives,
    launcherDirs: {
      epic: [join(pf86, 'Epic Games', 'Launcher')],
      gog: [join(pf86, 'GOG Galaxy')],
      ea: [join(pf, 'Electronic Arts', 'EA Desktop')],
      ubisoft: [join(pf86, 'Ubisoft', 'Ubisoft Game Launcher')],
      battlenet: [join(pf86, 'Battle.net')],
      rockstar: [join(pf, 'Rockstar Games', 'Launcher')],
    },
    onChange: (s) => {
      emit(ctx.getWindow(), IPC.library.onChange, s);
      void warnAboutUpdates();
    },
  });
  ctx.library = lib;

  // After an update, say which games with mods may now be broken (once per new version).
  const warnedFile = join(app.getPath('userData'), 'game-updates.json');
  const readWarned = (): Warned => {
    try {
      return JSON.parse(readFileSync(warnedFile, 'utf8')) as Warned;
    } catch {
      return {};
    }
  };
  async function warnAboutUpdates(): Promise<void> {
    for (const g of updatedToWarn(lib.installed(), readWarned(), Date.now())) {
      let known = 0;
      for (const k of ctx.knownMods ?? [])
        if (k.game.test(g.name)) known += (await k.list().catch(() => [])).length;
      const mine = ctx.phoneMods?.installed();
      const alton = [...(mine?.alton ?? []), ...(mine?.others ?? [])].filter(
        (m) => m.game.toLowerCase() === g.name.toLowerCase(),
      ).length;
      // The two lists overlap, so the bigger one is the honest count.
      const mods = Math.max(known, alton);
      // Another refresh may have warned while the lists were being read.
      const warned = readWarned();
      if (!mods || warned[g.key] === g.version) continue;
      writeFileSync(warnedFile, JSON.stringify({ ...warned, [g.key]: g.version }));
      const line = updateLine(g.name, mods);
      ctx.notify(line);
      ctx.command({ type: 'notice', text: line });
      ctx.audit.add('action', line);
    }
  }

  handle(IPC.library.state, () => lib.state());
  handle(IPC.library.refresh, () => lib.refresh());
  handle(IPC.library.add, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose the game’s folder',
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const dir = r.canceled ? '' : (r.filePaths[0] ?? '');
    if (!dir) return { ok: false, message: 'No folder chosen.' };
    const res = lib.addManual(dir);
    if (res.ok) ctx.audit.add('action', `Game library: added ${dir} by hand`);
    return res;
  });
  handle(IPC.library.remove, (key) => lib.remove(String(key ?? '')));
  handle(IPC.library.openFolder, async (key) => {
    const dir = lib.folderOf(String(key ?? ''));
    if (!dir) return { ok: false, message: 'That folder isn’t there any more.' };
    const err = await shell.openPath(dir);
    return err ? { ok: false, message: err } : { ok: true, message: 'Opened the folder.' };
  });

  // Search: installed games, and where each one's mods are looked after.
  ctx.search?.add('games', {
    kinds: ['game'],
    ttlMs: 0,
    items: () =>
      lib.installed().map((g) => ({
        id: `game:${g.key}`,
        kind: 'game' as const,
        label: g.name,
        hint: `Game · ${STORE_LABEL[g.store]}${g.version ? ` · ${g.version}` : ''}`,
        keywords: `game installed play ${g.store}`,
        open: { tab: g.modTab ?? 'library', ref: g.key },
      })),
  });

  // A first look shortly after start-up (not straight away: start-up has enough to do).
  if (process.platform === 'win32') {
    const t = setTimeout(() => void lib.refresh().catch(() => undefined), 20_000);
    t.unref?.();
    setInterval(() => void lib.refresh().catch(() => undefined), 30 * 60_000).unref?.();
  }
  return lib;
}
