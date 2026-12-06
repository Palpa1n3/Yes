/** Search everything (Stage F): one index in main over notes, lists, goals, memories, Alton's
 *  work, chat titles, installed games and mods. Each part of Alton adds a source; slow sources
 *  (ones that look in game folders) are cached so typing never sets off a folder scan. */
import { cleanQuery, MAX_HITS, search, type DataHit, type DataKind } from '@shared/search';

export interface SearchSource {
  /** What it gives (for the phone's allow-list and tests). */
  kinds: DataKind[];
  items(): DataHit[] | Promise<DataHit[]>;
  /** How long a result can be reused (0 = always fresh; for cheap, in-memory sources). */
  ttlMs: number;
}

export class SearchIndex {
  private readonly sources = new Map<string, SearchSource>();
  private readonly cache = new Map<string, { at: number; items: DataHit[] }>();
  private readonly pending = new Map<string, Promise<DataHit[]>>();

  constructor(private readonly now: () => number = Date.now) {}

  add(name: string, source: SearchSource): void {
    this.sources.set(name, source);
    this.cache.delete(name);
  }

  names(): string[] {
    return [...this.sources.keys()];
  }

  private async items(name: string, s: SearchSource): Promise<DataHit[]> {
    const hit = this.cache.get(name);
    if (s.ttlMs > 0 && hit && this.now() - hit.at < s.ttlMs) return hit.items;
    // One look at a time per source, however fast someone types.
    const running = this.pending.get(name);
    if (running) return running;
    const p = Promise.resolve()
      .then(() => s.items())
      .then((items) => {
        if (s.ttlMs > 0) this.cache.set(name, { at: this.now(), items });
        return items;
      })
      .catch(() => hit?.items ?? [])
      .finally(() => this.pending.delete(name));
    this.pending.set(name, p);
    return p;
  }

  /** The best matches across everything (only the given kinds, if any). */
  async query(q: unknown, opts: { kinds?: ReadonlySet<DataKind>; limit?: number } = {}) {
    const query = cleanQuery(q);
    if (!query) return [];
    const all: DataHit[] = [];
    await Promise.all(
      [...this.sources].map(async ([name, s]) => {
        if (opts.kinds && !s.kinds.some((k) => opts.kinds?.has(k))) return;
        const items = await this.items(name, s);
        all.push(...(opts.kinds ? items.filter((i) => opts.kinds?.has(i.kind)) : items));
      }),
    );
    // A steady order before ranking, so ties don't depend on which source answered first.
    all.sort((a, b) => a.id.localeCompare(b.id));
    return search(query, all, Math.min(opts.limit ?? MAX_HITS, MAX_HITS));
  }
}
