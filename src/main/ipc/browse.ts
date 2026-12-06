/** Games › Browse mods (Stage H1/H2): browse Nexus Mods, Modrinth and the Steam Workshop for
 *  your installed games, and download a chosen file (hash-checked). Nothing is installed here. */
import { app, safeStorage, shell } from 'electron';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { isAnySourcePage, type ModSourceId } from '@shared/mod-sources';
import type { MainContext } from '../context';
import { ModDownloads, type DownloadFs } from '../services/mod-downloads';
import { ModSources } from '../services/mod-sources';
import { SecretStore } from '../services/secret-store';
import { emit, handle } from './handle';

const nodeFs: DownloadFs = {
  exists: existsSync,
  mkdir: (p) => mkdirSync(p, { recursive: true }),
  create: (p) => {
    const out = createWriteStream(p);
    return {
      write: (b) => new Promise<void>((ok, bad) => out.write(b, (e) => (e ? bad(e) : ok()))),
      close: () =>
        new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok()))),
      abort: () => out.destroy(),
    };
  },
  rename: renameSync,
  remove: (p) => rmSync(p, { force: true }),
  read: (p) => {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      return null;
    }
  },
  writeText: (p, t) => {
    writeFileSync(`${p}.tmp`, t);
    renameSync(`${p}.tmp`, p);
  },
};

const SOURCES: ModSourceId[] = ['nexus', 'modrinth', 'workshop'];

export function registerBrowseIpc(ctx: MainContext): ModSources {
  const src = new ModSources({
    fetch: (...a) => fetch(...a),
    version: app.getVersion(),
    games: () => ctx.library?.installed() ?? [],
    readText: (p) => {
      try {
        return readFileSync(p, 'utf8');
      } catch {
        return null;
      }
    },
  });

  /** The game's source of this kind (only sources Alton itself found for that game). */
  const sourceOf = async (gameKey: unknown, source: unknown) => {
    if (!SOURCES.includes(source as ModSourceId)) throw new Error('Unknown mod site.');
    const g = (await src.games()).find((x) => x.key === String(gameKey ?? ''));
    const s = g?.sources.find((x) => x.source === source);
    if (!g || !s) throw new Error('That game can’t be browsed there.');
    return { g, s };
  };

  const key = new SecretStore(join(app.getPath('userData'), 'nexus-key.bin'), safeStorage);
  const downloads = new ModDownloads({
    fetch: (...a) => fetch(...a),
    fs: nodeFs,
    dir: join(app.getPath('userData'), 'mod-downloads'),
    version: app.getVersion(),
    nexusKey: () => key.get().then((k) => k ?? ''),
    openExternal: (u) => void shell.openExternal(u),
    log: (line) => ctx.audit.add('action', line),
    onChange: (list) => emit(ctx.getWindow(), IPC.browse.onDownloads, list),
  });

  handle(IPC.browse.games, () => src.games());
  handle(IPC.browse.search, async (gameKey, source, text, sort, page) => {
    const { g, s } = await sourceOf(gameKey, source);
    const o = sort === 'updated' || sort === 'new' ? sort : 'popular';
    return src.search(s, String(text ?? ''), o, Number(page) || 0, g.key);
  });
  handle(IPC.browse.details, async (gameKey, source, id) => {
    const { s } = await sourceOf(gameKey, source);
    return src.details(s.source, s.ref, String(id ?? ''));
  });
  handle(IPC.browse.image, (url) => src.image(String(url ?? '')));
  handle(IPC.browse.open, async (url) => {
    const u = String(url ?? '');
    if (!isAnySourcePage(u))
      return {
        ok: false,
        message: 'Alton only opens Nexus Mods, Modrinth and Steam Workshop pages.',
      };
    await shell.openExternal(u);
    return { ok: true, message: 'Opened in your browser.' };
  });

  // Downloads: only files of a mod on a site Alton found for that game.
  handle(IPC.browse.download, async (gameKey, source, modId, fileId, modName) => {
    const { g, s } = await sourceOf(gameKey, source);
    return downloads.start({
      gameKey: g.key,
      gameName: g.name,
      src: s,
      modId: String(modId ?? ''),
      fileId: String(fileId ?? ''),
      modName: String(modName ?? ''),
    });
  });
  handle(IPC.browse.downloads, () => downloads.all());
  handle(IPC.browse.cancel, (id) => downloads.cancel(String(id ?? '')));
  handle(IPC.browse.retry, (id) => downloads.retry(String(id ?? '')));
  handle(IPC.browse.forget, (id) => downloads.forget(String(id ?? '')));
  handle(IPC.browse.showFile, (id) => {
    const p = downloads.get(String(id ?? ''))?.path;
    if (!p || !existsSync(p)) return { ok: false, message: 'That file isn’t there any more.' };
    shell.showItemInFolder(p);
    return { ok: true, message: 'Shown in its folder.' };
  });
  return src;
}
