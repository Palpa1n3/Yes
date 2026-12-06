/** "Find mods that…" (Stage I): turning a wish like "make it more realistic" into searches, and
 *  merging what comes back. Pure parts only; Claude and the mod sites are in main. */
import type { ModCard } from './mod-sources';

export interface FoundMod {
  card: ModCard;
  /** Why it was picked, in a short sentence. */
  reason: string;
  /** Something to watch (clashes with or duplicates a mod you have). */
  caution?: string;
}

export interface FindResult {
  ok: boolean;
  message: string;
  found: FoundMod[];
  /** What was searched for (shown so the user can see how the wish was read). */
  queries: string[];
}

export const MAX_QUERIES = 5;
const FILLER = new Set(
  'a an and are as at be better but by can for from game games get give has have how i in into is it its like look looks make makes me more mod mods my of on or please so some that the them this to want with would you your'.split(
    ' ',
  ),
);
export const MAX_FOUND = 10;

/** Search words from Claude (or the user's own words): short, plain, no repeats. */
export function cleanQueries(raw: unknown, fallback: string): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const q of list) {
    if (typeof q !== 'string') continue;
    const t = q
      .replace(/[^\p{L}\p{N}'’ +&:.-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (t.length < 2 || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= MAX_QUERIES) break;
  }
  if (!out.length) {
    // Without Claude: the wish's own words, less the filler ("make the game look more…").
    const words = fallback
      .toLowerCase()
      .replace(/[^\p{L}\p{N}' -]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !FILLER.has(w));
    const uniq = [...new Set(words)];
    const tries = [uniq.slice(0, 2).join(' '), ...uniq.slice(0, 4)];
    for (const t of tries)
      if (t && !out.some((o) => o.toLowerCase() === t)) out.push(t.slice(0, 60));
    if (!out.length && fallback.trim()) out.push(fallback.replace(/\s+/g, ' ').trim().slice(0, 60));
    out.length = Math.min(out.length, MAX_QUERIES);
  }
  return out;
}

export interface Hit {
  card: ModCard;
  /** How many of the searches found it. */
  hits: number;
}

/** One list from several searches: the same mod once, the most-found first, then the most
 *  downloaded. Mods you already have are left out. */
export function mergeHits(results: ModCard[][]): Hit[] {
  const by = new Map<string, Hit>();
  for (const cards of results)
    for (const c of cards) {
      const k = `${c.source}:${c.id}`;
      const h = by.get(k);
      if (h) h.hits++;
      else by.set(k, { card: c, hits: 1 });
    }
  return [...by.values()]
    .filter((h) => !h.card.installed)
    .sort((a, b) => b.hits - a.hits || (b.card.downloads ?? 0) - (a.card.downloads ?? 0));
}

/** Claude's picks, checked: only mods that were really found, no repeats, short text. */
export function applyPicks(hits: Hit[], raw: unknown): FoundMod[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: FoundMod[] = [];
  const used = new Set<number>();
  for (const p of list) {
    const o = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
    const n = typeof o.n === 'number' ? Math.floor(o.n) : -1;
    const h = hits[n];
    if (!h || used.has(n)) continue;
    used.add(n);
    const reason =
      typeof o.reason === 'string' ? o.reason.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const caution =
      typeof o.caution === 'string' && o.caution.trim()
        ? o.caution.replace(/\s+/g, ' ').trim().slice(0, 200)
        : undefined;
    out.push({
      card: h.card,
      reason: reason || 'Matches what you asked for.',
      ...(caution ? { caution } : {}),
    });
    if (out.length >= MAX_FOUND) break;
  }
  return out;
}

/** Without Claude's ranking: the best-found mods, with a plain reason. */
export function plainPicks(hits: Hit[]): FoundMod[] {
  return hits.slice(0, MAX_FOUND).map((h) => ({
    card: h.card,
    reason: h.hits > 1 ? `Found by ${h.hits} of the searches.` : 'Found by your search.',
  }));
}
