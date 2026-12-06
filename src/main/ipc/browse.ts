/** Games › Browse mods (Stage H1): browse Nexus Mods, Modrinth and the Steam Workshop for your
 *  installed games. Read-only: nothing is downloaded or installed from here. */
import { app, shell } from 'electron';
import { readFileSync } from 'node:fs';
import { IPC } from '@shared/ipc';
import { isAnySourcePage, type ModSourceId } from '@shared/mod-sources';
import type { MainContext } from '../context';
import { ModSources } from '../services/mod-sources';
import { handle } from './handle';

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
  return src;
}
