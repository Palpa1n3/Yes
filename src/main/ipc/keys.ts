/** Settings › Keys: the CurseForge and mod.io keys. Each is tried against its own service before
 *  being saved, encrypted. Only "saved or not" goes back to the window. */
import { app, net, safeStorage } from 'electron';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { cleanModKey, type ModKeyId, type ModKeyStatus } from '@shared/mod-keys';
import { SecretStore } from '../services/secret-store';
import { handle } from './handle';

const NAME: Record<ModKeyId, string> = { curseforge: 'CurseForge', modio: 'mod.io' };

export function registerKeysIpc(): void {
  const store = (id: ModKeyId): SecretStore =>
    new SecretStore(join(app.getPath('userData'), `${id}-key.bin`), safeStorage);
  const stores: Record<ModKeyId, SecretStore> = {
    curseforge: store('curseforge'),
    modio: store('modio'),
  };
  const status = (): ModKeyStatus => ({
    curseforge: stores.curseforge.has(),
    modio: stores.modio.has(),
  });
  const isId = (v: unknown): v is ModKeyId => v === 'curseforge' || v === 'modio';

  handle(IPC.keys.status, () => status());
  handle(IPC.keys.set, async (id, rawKey, rawPath) => {
    if (!isId(id)) return { ok: false, message: 'Unknown key.' };
    const clean = cleanModKey(id, rawKey, rawPath);
    if (typeof clean === 'string') return { ok: false, message: clean };
    try {
      const r =
        id === 'curseforge'
          ? await net.fetch('https://api.curseforge.com/v1/games', {
              headers: { 'x-api-key': clean.key, accept: 'application/json' },
              signal: AbortSignal.timeout(20_000),
            })
          : await net.fetch(`${clean.path}/games?api_key=${clean.key}&_limit=1`, {
              headers: { accept: 'application/json' },
              signal: AbortSignal.timeout(20_000),
            });
      if (r.status === 401 || r.status === 403)
        return { ok: false, message: `${NAME[id]} refused that key.` };
      if (!r.ok) return { ok: false, message: `${NAME[id]} said ${r.status}.` };
    } catch {
      return { ok: false, message: `Couldn’t reach ${NAME[id]}. Check the internet.` };
    }
    try {
      await stores[id].set(id === 'modio' ? JSON.stringify(clean) : clean.key);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'It could not be saved.' };
    }
    return { ok: true, message: `Saved. ${NAME[id]} accepted the key.` };
  });
  handle(IPC.keys.clear, (id) => {
    if (isId(id)) stores[id].clear();
    return status();
  });
}
