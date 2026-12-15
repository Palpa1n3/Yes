/** Sync v2 for "Life" data (EXPANSION-PLAN.md, Stage D2a): the phone's people, payslips, price
 *  watches, reminders, and pay and sleep settings, kept the same on the PC and the phone.
 *
 *  Each item is a record with its own key, the time it last changed, and a deleted marker. The
 *  newest change to each record wins, and deletions carry across, so editing on both sides
 *  never makes duplicates or loses the later change. The phone doesn't have to note every edit:
 *  at sync time it compares each item with what it last saw (`detectChanges`). Pure; tested in
 *  tests/life-sync.test.ts. */
import type { Commitment } from './commitments';
import type { Practice } from './guitar';
import type { Payslip, PriceWatch } from './money';
import type { Person } from './phone';
import type { Shift } from './shifts';

/** A note shown when the phone next arrives at work (the phone's "At work" reminders). */
export interface WorkNote {
  text: string;
  at: number;
}

/** Work settings shared with the PC (the workplace's place on the map never leaves the phone). */
export interface WorkSettings {
  workName: string;
  /** The phone has a workplace set (so at-work notes can be shown). */
  workSet: boolean;
  /** Wake-up alarm this many minutes before a shift. */
  shiftLead: number;
  /** Lists shown when arriving at work. */
  workLists: string[];
}

export interface PaySettings {
  payRate: number;
  unpaidBreak: number;
  breakAll: boolean;
  payNext: string;
  payCycle: 0 | 7 | 14 | 28;
  payLag: number;
  payWeekOff: boolean;
  travel: number;
}

export interface SleepSettings {
  sleepOn: boolean;
  sleepHours: number;
}

export interface Reminder {
  what: string;
  at: number;
}

/** The phone's own working-out of the next payday (it has every shift, worked ones included). */
export interface PaydaySnapshot {
  day: string;
  periodStart: string;
  /** Exclusive. */
  periodEnd: string;
  hours: number;
  gross: number;
  net: number;
  shifts: number;
  /** When the phone worked it out. */
  at: number;
}

/** What each synced collection holds. */
export interface LifeData {
  people: Person[];
  payslips: Payslip[];
  priceWatches: PriceWatch[];
  reminders: Reminder[];
  /** Single records (one each). */
  pay: PaySettings[];
  sleep: SleepSettings[];
  payday: PaydaySnapshot[];
  /** Work (1.55): the rota, at-work notes and work settings. Only exchanged once both sides
   *  understand them (SyncFromPc.lifeKinds), so older phones and PCs keep the old shift sync. */
  shifts: Shift[];
  workNotes: WorkNote[];
  work: WorkSettings[];
  /** Promises (1.99.10). An older app on the other side just ignores them. */
  commitments: Commitment[];
  /** Guitar practice (1.99.14). */
  practice: Practice[];
}
export type Collection = keyof LifeData;
/** The work collections (see LifeData). */
export const WORK_COLLECTIONS: Collection[] = ['shifts', 'workNotes', 'work'];
export const COLLECTIONS: Collection[] = [
  'people',
  'payslips',
  'priceWatches',
  'reminders',
  'pay',
  'sleep',
  'payday',
  ...WORK_COLLECTIONS,
  'commitments',
  'practice',
];

export interface LifeRecord {
  /** "<collection>:<key>". */
  id: string;
  updatedAt: number;
  deleted?: boolean;
  /** The item (absent when deleted). */
  data?: unknown;
}

/** What the phone remembers about each record it has seen: a fingerprint and when it changed. */
export type LifeMeta = Record<string, { h: string; at: number; deleted?: boolean }>;

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** A stable key per item (things without their own id are keyed by what identifies them). */
export function itemKey(c: Collection, item: unknown): string {
  const o = (item ?? {}) as Record<string, unknown>;
  switch (c) {
    case 'people':
      return norm(String(o.name ?? ''));
    case 'payslips':
      return `${String(o.payDate ?? '')}|${String(o.periodStart ?? '')}`;
    case 'priceWatches':
      return String(o.id ?? o.url ?? '');
    case 'reminders':
      return `${Number(o.at) || 0}|${norm(String(o.what ?? ''))}`;
    case 'pay':
    case 'sleep':
      return 'settings';
    case 'payday':
      return 'next';
    case 'shifts':
      return o.start && o.end ? `${String(o.start)}/${String(o.end)}` : '';
    case 'workNotes':
      return norm(String(o.text ?? ''));
    case 'work':
      return 'settings';
    case 'commitments':
    case 'practice':
      return String(o.id ?? '');
  }
}

/** A fingerprint of an item's contents (key order doesn't matter). */
export function fingerprint(item: unknown): string {
  const sort = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v as Record<string, unknown>)
              .sort()
              .map((k) => [k, sort((v as Record<string, unknown>)[k])]),
          )
        : v;
  const s = JSON.stringify(sort(item)) ?? '';
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** Compare the phone's items with what it last saw: changed or new items get `now`, removed
 *  ones become deletions. Returns every record (for sending) and the updated memory. */
export function detectChanges(
  data: LifeData,
  meta: LifeMeta,
  now: number,
): { records: LifeRecord[]; meta: LifeMeta } {
  // Shifts over 70 days old are forgotten on both sides (pruneOldShifts).
  const next: LifeMeta = pruneOldShifts({ ...meta }, now);
  const seen = new Set<string>();
  const records: LifeRecord[] = [];
  for (const c of COLLECTIONS)
    for (const item of (data[c] ?? []) as unknown[]) {
      const k = itemKey(c, item);
      if (!k) continue;
      const id = `${c}:${k}`;
      if (seen.has(id)) continue; // the same thing twice: the first one counts
      if (tooOld(id, now)) continue; // both sides forget these (pruneOldShifts)
      seen.add(id);
      const h = fingerprint(item);
      const m = next[id];
      if (!m || m.deleted || m.h !== h) next[id] = { h, at: Math.max(now, (m?.at ?? 0) + 1) };
      records.push({ id, updatedAt: next[id]?.at ?? now, data: item });
    }
  for (const [id, m] of Object.entries(next)) {
    if (seen.has(id)) continue;
    if (tooOld(id, now)) continue;
    if (!m.deleted) next[id] = { h: '', at: Math.max(now, m.at + 1), deleted: true };
    records.push({ id, updatedAt: next[id]?.at ?? now, deleted: true });
  }
  return { records, meta: next };
}

/** Changes made here, stamped later than what they replace: the phone's clock may be ahead. */
export function newer(changes: LifeRecord[], current: LifeRecord[]): LifeRecord[] {
  const at = new Map(current.map((r) => [r.id, r.updatedAt]));
  return changes.map((r) => ({ ...r, updatedAt: Math.max(r.updatedAt, (at.get(r.id) ?? 0) + 1) }));
}

/** Merge records into a store: per record, the later change wins (ties keep what's there). */
export function mergeRecords(
  store: Record<string, LifeRecord>,
  incoming: LifeRecord[],
): { store: Record<string, LifeRecord>; changed: number } {
  const out = { ...store };
  let changed = 0;
  for (const r of incoming) {
    if (!isRecord(r)) continue;
    const have = out[r.id];
    if (have && have.updatedAt >= r.updatedAt) continue;
    out[r.id] = r.deleted
      ? { id: r.id, updatedAt: r.updatedAt, deleted: true }
      : { id: r.id, updatedAt: r.updatedAt, data: r.data };
    changed++;
  }
  return { store: out, changed };
}

/** Records back into the phone's lists (deleted ones left out), and the memory updated so the
 *  next `detectChanges` doesn't see them as the phone's own changes. */
export function applyRecords(
  data: LifeData,
  meta: LifeMeta,
  incoming: LifeRecord[],
): { data: LifeData; meta: LifeMeta; changed: number } {
  const byId = new Map<string, LifeRecord>();
  for (const r of incoming) if (isRecord(r)) byId.set(r.id, r);
  const next: LifeMeta = { ...meta };
  let changed = 0;
  const out = { ...data } as Record<Collection, unknown[]>;
  for (const c of COLLECTIONS) {
    const list = [...((data[c] ?? []) as unknown[])];
    const index = new Map(list.map((it, i) => [`${c}:${itemKey(c, it)}`, i]));
    for (const r of byId.values()) {
      if (!r.id.startsWith(`${c}:`)) continue;
      const mine = next[r.id];
      if (mine && mine.at >= r.updatedAt) continue; // the phone's own change is newer
      const at = index.get(r.id);
      if (r.deleted) {
        if (at !== undefined) list[at] = undefined;
        next[r.id] = { h: '', at: r.updatedAt, deleted: true };
      } else {
        if (at !== undefined) list[at] = r.data;
        else list.push(r.data);
        next[r.id] = { h: fingerprint(r.data), at: r.updatedAt };
      }
      changed++;
    }
    out[c] = list.filter((x) => x !== undefined);
  }
  return { data: out as unknown as LifeData, meta: next, changed };
}

/** Live (not deleted) items of one collection from a store, newest change first. */
export function liveItems<C extends Collection>(
  store: Record<string, LifeRecord>,
  c: C,
): LifeData[C] {
  return Object.values(store)
    .filter((r) => r.id.startsWith(`${c}:`) && !r.deleted)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => r.data) as LifeData[C];
}

function isRecord(r: unknown): r is LifeRecord {
  const o = r as Partial<LifeRecord> | null;
  // The id carries the item's own words (a reminder's is its time and text), so the limit has
  // to be well past the longest text a form takes: at 200, long reminders vanished.
  return (
    !!o &&
    typeof o.id === 'string' &&
    /^(people|payslips|priceWatches|reminders|pay|sleep|payday|shifts|workNotes|work|commitments|practice):.{1,1000}$/.test(
      o.id,
    ) &&
    typeof o.updatedAt === 'number' &&
    Number.isFinite(o.updatedAt)
  );
}

/** Shifts that ended this long ago are dropped on both sides (mergeShifts keeps 70 days). */
const SHIFT_KEEP_MS = 70 * 86_400_000;

/** The end time of a "shifts:<start>/<end>" id (ms), or null for other ids. */
function shiftEnd(id: string): number | null {
  const m = /^shifts:[^/]+\/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(id);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  return new Date(y, mo - 1, d, h, mi).getTime();
}

/** A shift that ended over 70 days ago (other records never are). */
function tooOld(id: string, now: number): boolean {
  const end = shiftEnd(id);
  return end !== null && end <= now - SHIFT_KEEP_MS;
}

/** Forget shifts (and their deletion markers) that ended over 70 days ago, so the records
 *  sent at each sync don't grow week after week. Works on a store or on the phone's memory. */
export function pruneOldShifts<T>(byId: Record<string, T>, now: number): Record<string, T> {
  const cutoff = now - SHIFT_KEEP_MS;
  const out: Record<string, T> = {};
  for (const [id, v] of Object.entries(byId)) {
    const end = shiftEnd(id);
    if (end === null || end > cutoff) out[id] = v;
  }
  return out;
}
