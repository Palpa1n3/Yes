/** Red Dead Redemption 2 mods screen channels (see services/rdr2-mods.ts). */
import { dialog, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { RDR2_EXE, RDR2_STEAM_ID, type Rdr2Status } from '@shared/rdr2';
import type { MainContext } from '../context';
import { epicGames, steamGames } from '../services/installed-games';
import { Rdr2Mods, rdr2Running, rockstarDir } from '../services/rdr2-mods';
import { handle } from './handle';
import { steamPath } from './games';

export function registerRdr2Ipc(ctx: MainContext): void {
  const mods = new Rdr2Mods({
    async candidates() {
      const out: Array<{ dir: string; store: Rdr2Status['store'] }> = [];
      const chosen = ctx.settings.get().rdr2Dir;
      if (chosen) out.push({ dir: chosen, store: 'chosen' });
      const sp = await steamPath();
      const steam = sp ? steamGames(sp).find((g) => g.id === RDR2_STEAM_ID) : undefined;
      if (steam) out.push({ dir: steam.dir, store: 'steam' });
      const epic = epicGames(
        join(
          process.env.ProgramData ?? 'C:\\ProgramData',
          'Epic',
          'EpicGamesLauncher',
          'Data',
          'Manifests',
        ),
      ).find((g) => /red dead redemption 2/i.test(g.name));
      if (epic) out.push({ dir: epic.dir, store: 'epic' });
      const rs = await rockstarDir();
      if (rs) out.push({ dir: rs, store: 'rockstar' });
      out.push({
        dir: join(
          process.env.ProgramFiles ?? 'C:\\Program Files',
          'Rockstar Games',
          'Red Dead Redemption 2',
        ),
        store: 'rockstar',
      });
      return out;
    },
    running: rdr2Running,
    log: (line) => ctx.audit.add('action', line),
  });

  handle(IPC.rdr2.status, () => mods.status());
  handle(IPC.rdr2.toggle, (id, on) => mods.toggle(String(id ?? ''), on === true));
  handle(IPC.rdr2.online, (ready) => (ready === true ? mods.readyForOnline() : mods.modsBackOn()));
  handle(IPC.rdr2.pickFolder, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose your Red Dead Redemption 2 folder (the one with RDR2.exe)',
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const dir = r.canceled ? '' : (r.filePaths[0] ?? '');
    if (!dir) return { ok: false, message: 'No folder chosen.' };
    if (!existsSync(join(dir, RDR2_EXE)))
      return { ok: false, message: 'That folder doesn’t have RDR2.exe in it.' };
    ctx.updateSettings({ rdr2Dir: dir });
    return { ok: true, message: 'Got it.' };
  });
  handle(IPC.rdr2.openFolder, async (): Promise<undefined> => {
    const s = await mods.status();
    if (s.found) void shell.openPath(s.dir);
    return undefined;
  });
}
