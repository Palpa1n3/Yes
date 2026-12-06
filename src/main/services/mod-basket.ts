/** Works out a basket of mods: the chosen ones, what they need (two levels deep), what you
 *  already have, and which file of each to download. Read-only: nothing is downloaded here. */
import { normName } from '@shared/compat';
import {
  MAX_BASKET,
  modIdFromUrl,
  ownedNames,
  pickFile,
  type BasketEntry,
  type BasketItem,
  type BasketPlan,
} from '@shared/basket';
import type { ModDetails, ModSourceId } from '@shared/mod-sources';

export interface BasketDeps {
  details(source: ModSourceId, id: string): Promise<ModDetails>;
  installed: string[];
  version?: string;
  loader?: string;
}

export async function resolveBasket(d: BasketDeps, chosen: BasketItem[]): Promise<BasketPlan> {
  const own = ownedNames(d.installed);
  const entries: BasketEntry[] = [];
  const unresolved: BasketPlan['unresolved'] = [];
  const seen = new Set<string>();
  const queue: Array<{ item: BasketItem; role: 'chosen' | 'needed'; by?: string; depth: number }> =
    chosen.slice(0, MAX_BASKET).map((item) => ({ item, role: 'chosen', depth: 0 }));
  let capped = chosen.length > MAX_BASKET;
  while (queue.length) {
    const q = queue.shift();
    if (!q) break;
    const key = `${q.item.source}:${q.item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (entries.length >= MAX_BASKET) {
      capped = true;
      break;
    }
    let m: ModDetails;
    try {
      m = await d.details(q.item.source, q.item.id);
    } catch {
      unresolved.push({ name: q.item.id, neededBy: q.by ?? 'your list' });
      continue;
    }
    const f = pickFile(m.files, d.version, d.loader);
    entries.push({
      source: m.source,
      id: m.id,
      name: m.name,
      fileId: f?.id ?? '',
      fileName: f?.name ?? '',
      ...(f?.sizeMB ? { sizeMB: f.sizeMB } : {}),
      role: q.role,
      ...(q.by ? { neededBy: q.by } : {}),
      ...(own.has(normName(m.name)) ? { have: true } : {}),
    });
    if (q.depth >= 2) continue;
    for (const r of m.requires) {
      const id = r.id || modIdFromUrl(m.source, r.url);
      if (!id) {
        if (!own.has(normName(r.name)) && !unresolved.some((u) => u.name === r.name))
          unresolved.push({ name: r.name, neededBy: m.name });
        continue;
      }
      if (seen.has(`${m.source}:${id}`)) continue;
      queue.push({
        item: { source: m.source, id },
        role: 'needed',
        by: m.name,
        depth: q.depth + 1,
      });
    }
  }
  const todo = entries.filter((e) => !e.have && e.fileId).length;
  const needed = entries.filter((e) => e.role === 'needed' && !e.have).length;
  return {
    ok: entries.length > 0,
    message: entries.length
      ? `${todo} to download${needed ? `, ${needed} of them needed by your picks` : ''}.${capped ? ` (Limited to ${MAX_BASKET} mods at a time.)` : ''}`
      : 'Nothing to work out.',
    entries,
    unresolved,
  };
}
