/** Red Dead Redemption 2 mods screen channels (see services/rdr2-mods.ts). */
import { rdr2Check } from '@shared/mod-checkup';
import { modsSource } from './search';
import { dialog, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { RDR2_EXE, RDR2_STEAM_ID, rdr2Warnings, type Rdr2Status } from '@shared/rdr2';
import type { MainContext } from '../context';
import { epicGames, steamGames } from '../services/installed-games';
import { Rdr2Mods, rdr2Running, rockstarDir } from '../services/rdr2-mods';
import { Rdr2Installer } from '../services/rdr2-installer';
import { Rdr2Batch } from '../services/rdr2-batch';
import { nexusModId, pickMatch } from '@shared/rdr2-install';
import { nexusSearch } from '../services/nexus-graphql';
import { handle } from './handle';
import { steamPath } from './games';

/** Alton's chat reads RDR2 mods through this (set when the screen's channels start). */
export let rdr2Tool: (() => Promise<unknown>) | null = null;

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

  const installer = new Rdr2Installer({
    status: () => mods.status(),
    log: (line) => ctx.audit.add('action', line),
    openExternal: (url) => {
      if (/^https:\/\/www\.nexusmods\.com\//.test(url)) void shell.openExternal(url);
    },
  });
  ctx.modTools = { ...ctx.modTools, rdr2: installer };
  ctx.knownMods = [
    ...(ctx.knownMods ?? []),
    {
      game: /red dead redemption 2/i,
      seen: 'the scripts and mods in your Red Dead folder',
      complete: true,
      list: async () => {
        const all = (await mods.status()).mods;
        // The loader pieces go by file name: give them the names mod pages use.
        const CORE: Record<string, string[]> = {
          'scripthookrdr2.dll': ['Script Hook RDR2', 'ScriptHook'],
          'dinput8.dll': ['ASI Loader', 'Dinput8'],
          'version.dll': ['ASI Loader'],
        };
        const lml = all.some((m) => m.kind === 'lml');
        return [
          ...(lml ? [{ name: 'Lenny’s Mod Loader', aliases: ['LML', 'Lennys Mod Loader'] }] : []),
          ...all.map((m) => ({
            name: m.name,
            aliases: [m.file.replace(/\.(asi|dll)$/i, ''), ...(CORE[m.file.toLowerCase()] ?? [])],
            ...(m.version ? { version: m.version } : {}),
            off: !m.enabled,
          })),
        ];
      },
    },
  ];
  const failed = (e: unknown) => ({
    result: { ok: false, message: e instanceof Error ? e.message : 'Something went wrong.' },
  });

  handle(IPC.rdr2.status, () => mods.status());
  ctx.modChecks = [
    ...(ctx.modChecks ?? []),
    { game: 'Red Dead Redemption 2', run: async () => rdr2Check(await mods.status()) },
  ];
  ctx.search?.add(
    'rdr2',
    modsSource('Red Dead Redemption 2', 'rdr2', async () =>
      (await mods.status()).mods.map((m) => ({
        id: m.id,
        name: m.name,
        about: m.about,
        on: m.enabled,
      })),
    ),
  );
  handle(IPC.rdr2.fromNexus, async (input) => {
    const id = nexusModId(String(input ?? ''));
    if (!id)
      return {
        result: { ok: false, message: 'Paste a Red Dead Redemption 2 mod link from Nexus.' },
      };
    return installer.fromNexus(id).catch(failed);
  });
  handle(IPC.rdr2.fromDownloads, () => installer.fromDownloads().catch(failed));
  handle(IPC.rdr2.pickFile, async () => {
    const win = ctx.getWindow();
    const opts = {
      title: 'Choose a mod to set up (.zip, .7z or .rar)',
      properties: ['openFile' as const],
      filters: [{ name: 'Mod archives', extensions: ['zip', '7z', 'rar'] }],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const f = r.canceled ? '' : (r.filePaths[0] ?? '');
    if (!f) return { result: { ok: false, message: 'No file chosen.' } };
    return installer.prepare(f).catch(failed);
  });
  handle(IPC.rdr2.install, (id) => installer.install(String(id ?? '')));
  handle(IPC.rdr2.cancel, (id): undefined => {
    installer.cancel(String(id ?? ''));
    return undefined;
  });
  handle(IPC.rdr2.installed, () => installer.installed());
  handle(IPC.rdr2.remove, (name) => installer.remove(String(name ?? '')));
  handle(IPC.rdr2.progress, () => installer.progress);
  handle(IPC.rdr2.scriptHookInfo, () =>
    installer
      .scriptHookInfo()
      .catch(() => ({ installed: null, latest: null, released: '', newer: false })),
  );
  handle(IPC.rdr2.getScriptHook, () => installer.getScriptHook().catch(failed));
  handle(IPC.rdr2.allowWrites, () => mods.allowWrites());

  const batch = new Rdr2Batch(installer, {
    status: () => mods.status(),
    log: (line) => ctx.audit.add('action', line),
  });
  handle(IPC.rdr2.listFind, (text) => batch.find(String(text ?? '').slice(0, 50_000)));
  handle(IPC.rdr2.listChoose, (key, pick) => batch.choose(String(key ?? ''), pick));
  handle(IPC.rdr2.listStart, () => batch.start());
  handle(IPC.rdr2.listCancel, () => batch.cancel());
  handle(IPC.rdr2.listView, () => batch.view());
  handle(IPC.rdr2.listInstall, () => batch.installAll());
  handle(IPC.rdr2.checkUpdates, () => batch.checkUpdates());
  let described: { at: number; map: Record<string, string> } | null = null;
  const describe = async (): Promise<Record<string, string>> => {
    if (described && Date.now() - described.at < 86_400_000) return described.map;
    const s = await mods.status();
    const map: Record<string, string> = {};
    const game = { domain: 'reddeadredemption2', id: 3024 };
    for (const m of s.mods.filter((x) => x.kind !== 'core' && x.file.toLowerCase() !== 'stream')) {
      try {
        const p = pickMatch(m.name, await nexusSearch(game, { name: m.name }));
        if (p.best && p.sure && p.best.summary) map[m.id] = p.best.summary;
      } catch {
        /* no description for this one */
      }
    }
    described = { at: Date.now(), map };
    return map;
  };
  handle(IPC.rdr2.describe, describe);
  // For Alton's chat: what's installed and what each mod does (read-only).
  rdr2Tool = async () => {
    const s = await mods.status();
    if (!s.found)
      return { error: 'Red Dead Redemption 2 isn’t installed (or Alton can’t find it).' };
    const about = await describe().catch(() => ({}) as Record<string, string>);
    return {
      game: 'Red Dead Redemption 2',
      scriptHook: s.scriptHook,
      lennysModLoader: s.lml,
      readyForOnline: s.onlineReady,
      problems: rdr2Warnings(s),
      mods: s.mods.map((m) => ({
        name: m.name,
        kind:
          m.kind === 'asi'
            ? 'script mod (.asi)'
            : m.kind === 'lml'
              ? 'Lenny’s Mod Loader mod'
              : 'loader',
        on: m.enabled,
        ...(about[m.id] ? { whatItDoes: about[m.id] } : m.about ? { whatItDoes: m.about } : {}),
      })),
    };
  };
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
