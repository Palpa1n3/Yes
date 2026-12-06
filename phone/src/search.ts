/** Search everything on the phone (Stage F): the phone's own data always, plus the PC's when
 *  paired (GET /api/search; an older PC or no connection just means phone results only).
 *  Tapping a result only opens the screen it's on; nothing is run or changed. */
import {
  DATA_KIND_LABEL,
  firstLine,
  norm,
  search,
  type DataKind,
  type SearchEntry,
} from '@shared/search';
import type { PhoneChat, Person, SyncFromPc } from '@shared/phone';
import type { PcConn } from './pc';
import { pcApi } from './pc';

export interface PhoneHit extends SearchEntry {
  kind: DataKind | 'person' | 'reminder';
  /** The phone screen it's on. */
  view: string;
  /** A phone chat to open. */
  chatId?: string;
  /** From the PC (rather than this phone). */
  pc?: boolean;
}

const hit = (
  kind: PhoneHit['kind'],
  id: string,
  text: string,
  hint: string,
  view: string,
  extra: Partial<PhoneHit> = {},
): PhoneHit => ({
  id: `${kind}:${id}`,
  kind,
  label: firstLine(text) || kind,
  hint,
  keywords: text.slice(0, 2000),
  view,
  ...extra,
});

/** Everything on this phone that can be searched. */
export interface PhoneData {
  lists: SyncFromPc['lists'];
  notes: string[];
  memories: string[];
  goals: Array<{ title: string; progress: number }>;
  people: Person[];
  reminders: Array<{ what: string; at: number }>;
  chats: PhoneChat[];
}

/** Everything on this phone that can be searched (the app's state fits this). */
export function phoneEntries(S: PhoneData): PhoneHit[] {
  const out: PhoneHit[] = [];
  S.lists.forEach((l, i) => {
    out.push(hit('list', String(i), l.name, `List · ${l.items.length} items`, 'people'));
    l.items.forEach((it, j) =>
      out.push(hit('item', `${i}/${j}`, it.text, `${l.name}${it.done ? ' · done' : ''}`, 'people')),
    );
  });
  S.notes.forEach((n, i) => out.push(hit('note', String(i), n, 'Note', 'people')));
  S.memories.forEach((m, i) => out.push(hit('memory', String(i), m, 'Memory', 'people')));
  S.goals.forEach((g, i) =>
    out.push(hit('goal', String(i), g.title, `Goal · ${g.progress}%`, 'people')),
  );
  S.people.forEach((p, i) =>
    out.push(
      hit('person', String(i), p.name, 'Person', 'people', {
        keywords: [p.name, p.snap, p.email].filter(Boolean).join(' '),
      }),
    ),
  );
  S.reminders.forEach((r, i) =>
    out.push(
      hit(
        'reminder',
        String(i),
        r.what,
        `Reminder · ${new Date(r.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}`,
        'today',
      ),
    ),
  );
  for (const c of S.chats)
    out.push(hit('chat', c.id, c.title || 'Chat', 'Chat on this phone', 'chat', { chatId: c.id }));
  return out;
}

/** Where a PC result opens on the phone. */
const PC_VIEW: Record<DataKind, string> = {
  note: 'people',
  list: 'people',
  item: 'people',
  goal: 'people',
  memory: 'people',
  task: 'pc',
  project: 'pc',
  chat: 'pc',
  game: 'pc',
  mod: 'pc',
};

interface PcHit {
  id: string;
  kind: DataKind;
  label: string;
  hint: string;
}

/** The PC's results ([] when not paired, on an older PC, or on any error). */
export async function pcEntries(c: PcConn | null, q: string): Promise<PhoneHit[]> {
  if (!c || q.trim().length < 2) return [];
  try {
    const r = await pcApi<{ hits?: PcHit[] }>(
      c,
      'GET',
      `/api/search?q=${encodeURIComponent(q.trim().slice(0, 200))}`,
      undefined,
      6000,
    );
    return (r.hits ?? [])
      .filter((h) => h && typeof h.label === 'string' && h.kind in PC_VIEW)
      .map((h) => ({
        id: `pc:${h.id}`,
        kind: h.kind,
        label: h.label.slice(0, 120),
        hint: `On your PC · ${String(h.hint ?? DATA_KIND_LABEL[h.kind]).slice(0, 80)}`,
        keywords: '',
        view: PC_VIEW[h.kind],
        pc: true,
      }));
  } catch {
    return [];
  }
}

/** Phone results first, then the PC's (leaving out ones the phone already has a copy of). */
export function mergeHits(q: string, local: PhoneHit[], pc: PhoneHit[], limit = 8): PhoneHit[] {
  const mine = search(q, local, limit);
  const seen = new Set(mine.map((h) => `${h.kind}|${norm(h.label)}`));
  const theirs = pc.filter((h) => !seen.has(`${h.kind}|${norm(h.label)}`)).slice(0, limit);
  return [...mine, ...theirs];
}

/** Draws the results as buttons; `open` is called with the tapped one. */
export function renderHits(box: HTMLElement, hits: PhoneHit[], open: (h: PhoneHit) => void): void {
  box.textContent = '';
  for (const h of hits) {
    const b = document.createElement('button');
    b.className = 'li';
    b.style.width = '100%';
    b.style.textAlign = 'left';
    const name = document.createElement('span');
    name.textContent = h.label;
    const where = document.createElement('small');
    where.className = 'dim';
    where.style.display = 'block';
    where.textContent = h.hint;
    b.append(name, where);
    b.onclick = () => open(h);
    box.appendChild(b);
  }
  box.hidden = !hits.length;
}
