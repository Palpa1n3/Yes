/** Skyrim mods screen channels (see services/skyrim-mods.ts). */
import { skyrimCheck } from '@shared/mod-checkup';
import { modsSource } from './search';
import { dialog, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { SKYRIM_SE_STEAM_ID, type SkyrimStatus } from '@shared/skyrim';
import type { MainContext } from '../context';
import { steamGames } from '../services/installed-games';
import { SkyrimMods } from '../services/skyrim-mods';
import { handle } from './handle';
import { steamPath } from './games';

/** Alton's chat reads Skyrim mods through this (set when the screen's channels start). */
export let skyrimTool: (() => Promise<unknown>) | null = null;

export function registerSkyrimIpc(ctx: MainContext): void {
  const sky = new SkyrimMods({
    async candidates() {
      const out: Array<{ dir: string; store: SkyrimStatus['store'] }> = [];
      const chosen = ctx.settings.get().skyrimDir;
      if (chosen) out.push({ dir: chosen, store: 'chosen' });
      const sp = await steamPath();
      const steam = sp ? steamGames(sp).find((g) => g.id === SKYRIM_SE_STEAM_ID) : undefined;
      if (steam) out.push({ dir: steam.dir, store: 'steam' });
      return out;
    },
    log: (line) => ctx.audit.add('action', line),
    openExternal: (url) => {
      if (/^https:\/\/www\.nexusmods\.com\//.test(url)) void shell.openExternal(url);
    },
  });
  const failed = (e: unknown) => ({
    ok: false,
    message: e instanceof Error ? e.message : 'Something went wrong.',
  });

  handle(IPC.skyrim.status, () => sky.status());
  ctx.modChecks = [
    ...(ctx.modChecks ?? []),
    { game: 'Skyrim Special Edition', run: async () => skyrimCheck(await sky.status()) },
  ];
  ctx.knownMods = [
    ...(ctx.knownMods ?? []),
    {
      game: /skyrim/i,
      seen: 'the mods in Vortex',
      complete: false,
      list: async () => {
        const s = await sky.status();
        return [
          ...(s.skse.installed
            ? [
                {
                  name: 'SKSE64',
                  aliases: ['Skyrim Script Extender', 'SKSE'],
                  version: s.skse.version,
                },
              ]
            : []),
          ...s.vortex.staged
            .filter((m) => !m.collection)
            .map((m) => ({
              name: m.name,
              source: 'nexus',
              ...(m.modId != null ? { modId: String(m.modId) } : {}),
              version: m.version,
            })),
        ];
      },
    },
  ];
  ctx.search?.add(
    'skyrim',
    modsSource('Skyrim', 'skyrim', async () =>
      (await sky.status()).vortex.staged.map((m) => ({ id: m.folder, name: m.name })),
    ),
  );
  handle(IPC.skyrim.play, () => sky.play());
  handle(IPC.skyrim.openVortex, () => sky.openVortex());
  handle(IPC.skyrim.getSkse, () => sky.getSkse().catch(failed));
  handle(IPC.skyrim.listFind, (text) => sky.find(String(text ?? '').slice(0, 50_000)));
  handle(IPC.skyrim.listChoose, (key, pick) => sky.choose(String(key ?? ''), pick));
  handle(IPC.skyrim.listStart, () => sky.start());
  handle(IPC.skyrim.listCancel, () => sky.cancel());
  handle(IPC.skyrim.listView, () => sky.view());
  handle(IPC.skyrim.checkUpdates, () => sky.checkUpdates());
  handle(IPC.skyrim.describe, () => sky.describe().catch(() => ({})));
  skyrimTool = () => sky.tool();
  handle(IPC.skyrim.pluginPlan, () => sky.pluginPlan().catch(() => []));
  handle(IPC.skyrim.fixPlugin, (folder, action) =>
    sky.fixPlugin(String(folder ?? ''), action === 'update' ? 'update' : 'off').catch(failed),
  );
  handle(IPC.skyrim.pickFolder, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose your Skyrim Special Edition folder (the one with SkyrimSE.exe)',
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const dir = r.canceled ? '' : (r.filePaths[0] ?? '');
    if (!dir) return { ok: false, message: 'No folder chosen.' };
    if (!existsSync(join(dir, 'SkyrimSE.exe')))
      return { ok: false, message: 'That folder doesn’t have SkyrimSE.exe in it.' };
    ctx.updateSettings({ skyrimDir: dir });
    return { ok: true, message: 'Got it.' };
  });
}
