/** Search everything (EXPANSION-PLAN.md §4, Stage F): one scorer for the PC's Ctrl+K, the index in
 *  main and the phone, so they all rank results the same way. */

export interface SearchEntry {
  id: string;
  kind: string;
  label: string;
  /** Where it is ("PC", "Settings › Look") or what it does. */
  hint: string;
  keywords: string;
}

export const norm = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** How well an entry matches (0 = not at all). Label matches beat keyword matches; whole-word
 *  starts beat matches inside a word; every typed word must match somewhere. */
export function matchScore(query: string, e: SearchEntry): number {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const label = norm(e.label);
  const hay = `${label} ${norm(e.keywords)} ${norm(e.hint)}`;
  let score = 0;
  for (const w of words) {
    if (label.startsWith(w)) score += 30;
    else if (` ${label}`.includes(` ${w}`)) score += 20;
    else if (label.includes(w)) score += 10;
    else if (` ${hay}`.includes(` ${w}`)) score += 6;
    else if (hay.includes(w)) score += 2;
    else return 0;
  }
  if (label === norm(query)) score += 50;
  return score;
}

/** The best matches, best first (ties keep the given order). */
export function search<T extends SearchEntry>(query: string, entries: T[], limit = 12): T[] {
  return entries
    .map((e, i) => ({ e, i, s: matchScore(query, e) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

/* ── Your data ─────────────────────────────────────────────────────────────────────────── */

export type DataKind =
  'note' | 'list' | 'item' | 'goal' | 'memory' | 'task' | 'project' | 'chat' | 'game' | 'mod';

/** Where a result opens: a PC section (and the thing in it). Opening never runs anything. */
export interface SearchOpen {
  tab: string;
  /** A chat id, list id… */
  ref?: string;
}

export interface DataHit extends SearchEntry {
  kind: DataKind;
  open: SearchOpen;
}

export const DATA_KIND_LABEL: Record<DataKind, string> = {
  note: 'Note',
  list: 'List',
  item: 'List item',
  goal: 'Goal',
  memory: 'Memory',
  task: 'Alton’s work',
  project: 'Project',
  chat: 'Chat',
  game: 'Game',
  mod: 'Mod',
};

export const MAX_QUERY = 200;
export const MAX_HITS = 30;

/** Long text → a one-line label (the full text still matches, through keywords). */
export function firstLine(text: string, max = 80): string {
  const line = (text.split('\n').find((l) => l.trim()) ?? '').trim().replace(/\s+/g, ' ');
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** A hit for long text: first line as the label, everything else searchable. */
export function textHit(
  kind: DataKind,
  id: string,
  text: string,
  hint: string,
  open: SearchOpen,
  extra = '',
): DataHit {
  return {
    id: `${kind}:${id}`,
    kind,
    label: firstLine(text) || DATA_KIND_LABEL[kind],
    hint,
    keywords: `${text.slice(0, 4000)} ${extra}`,
    open,
  };
}

/** Cleans a query from the UI or the phone ('' if there's nothing to search for). */
export const cleanQuery = (q: unknown): string =>
  typeof q === 'string' ? q.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY) : '';

/** What the phone gets: no file paths, short text only. */
export function forPhone(h: DataHit): Omit<DataHit, 'keywords'> {
  return { id: h.id, kind: h.kind, label: h.label, hint: h.hint.slice(0, 120), open: h.open };
}
