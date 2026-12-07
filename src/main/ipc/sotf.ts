/** Sons of the Forest mods screen channels (see services/sotf-mods.ts). */
import { sotfCheck } from '@shared/mod-checkup';
import { modsSource } from './search';
import { dialog, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { SOTF_EXE, SOTF_STEAM_ID, type SotfStatus } from '@shared/sotf';
import type { MainContext } from '../context';
import { steamGames } from '../services/installed-games';
import { SotfInstaller } from '../services/sotf-installer';
import { SotfMods } from '../services/sotf-mods';
import { handle } from './handle';
import { steamPath } from './games';

/** Alton's chat reads Sons of the Forest mods through this. */
export let sotfTool: (() => Promise<unknown>) | null = null;

export function registerSotfIpc(ctx: MainContext): void {
  const sotf = new SotfMods({
    async candidates() {
      const out: Array<{ dir: string; store: SotfStatus['store'] }> = [];
      const chosen = ctx.settings.get().sotfDir;
      if (chosen) out.push({ dir: chosen, store: 'chosen' });
      const sp = await steamPath();
      const steam = sp ? steamGames(sp).find((g) => g.id === SOTF_STEAM_ID) : undefined;
      if (steam) out.push({ dir: steam.dir, store: 'steam' });
      return out;
    },
    log: (line) => ctx.audit.add('action', line),
    openExternal: (url) => {
      if (/^https:\/\/(www\.)?(nexusmods\.com|github\.com|sotf-mods\.com)\//.test(url))
        void shell.openExternal(url);
    },
  });
  const failed = (e: unknown) => ({
    ok: false,
    message: e instanceof Error ? e.message : 'Something went wrong.',
  });

  const list = new SotfInstaller({
    status: () => sotf.status(),
    log: (line) => ctx.audit.add('action', line),
    openExternal: (url) => {
      if (/^https:\/\//.test(url)) void shell.openExternal(url);
    },
  });
  ctx.modTools = { ...ctx.modTools, sotf: list };
  ctx.knownMods = [
    ...(ctx.knownMods ?? []),
    {
      game: /sons of the forest/i,
      seen: 'the mods in your Sons of the Forest Mods folder',
      complete: true,
      list: async () => {
        const s = await sotf.status();
        return [
          ...(s.loader ? [{ name: 'RedLoader', aliases: ['Red Loader'] }] : []),
          ...s.mods.map((m) => ({ name: m.name, aliases: [m.id], version: m.version, off: !m.on })),
        ];
      },
    },
  ];
  handle(IPC.sotf.listFind, (text) => list.find(String(text ?? '').slice(0, 50_000)));
  handle(IPC.sotf.listChoose, (key, pick) => list.choose(String(key ?? ''), pick));
  handle(IPC.sotf.listStart, () => list.start());
  handle(IPC.sotf.listCancel, () => list.cancel());
  handle(IPC.sotf.listView, () => list.view());
  handle(IPC.sotf.listInstall, () => list.installAll());
  handle(IPC.sotf.checkUpdates, () => list.checkUpdates());
  sotfTool = () => sotf.tool();
  handle(IPC.sotf.status, () => sotf.status());
  ctx.modChecks = [
    ...(ctx.modChecks ?? []),
    { game: 'Sons of the Forest', run: async () => sotfCheck(await sotf.status()) },
  ];
  ctx.search?.add(
    'sotf',
    modsSource('Sons of the Forest', 'sotf', async () =>
      (await sotf.status()).mods.map((m) => ({
        id: m.id,
        name: m.name,
        about: m.description,
        on: m.on,
      })),
    ),
  );
  handle(IPC.sotf.toggle, (id, on) =>
    sotf.toggle(String(id ?? '').slice(0, 120), on === true).catch(failed),
  );
  handle(IPC.sotf.find, async (name) => sotf.find(String(name ?? '')));
  handle(IPC.sotf.openPage, (id) => sotf.openPage(String(id ?? '')).catch(failed));
  handle(IPC.sotf.pickFolder, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose your Sons of the Forest folder (the one with SonsOfTheForest.exe)',
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const dir = r.canceled ? '' : (r.filePaths[0] ?? '');
    if (!dir) return { ok: false, message: 'No folder chosen.' };
    if (!existsSync(join(dir, SOTF_EXE)))
      return { ok: false, message: 'That folder doesn’t have SonsOfTheForest.exe in it.' };
    ctx.updateSettings({ sotfDir: dir });
    return { ok: true, message: 'Got it.' };
  });
}
