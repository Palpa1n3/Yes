/** Sync v2 for "Life" data (EXPANSION-PLAN.md, Stage D2a): the phone's people, payslips, price
 *  watches, reminders, and pay and sleep settings, kept the same on the PC and the phone.
 *
 *  Each item is a record with its own key, the time it last changed, and a deleted marker. The
 *  newest change to each record wins, and deletions carry across, so editing on both sides
 *  never makes duplicates or loses the later change. The phone doesn't have to note every edit:
 *  at sync time it compares each item with what it last saw (`detectChanges`). Pure; tested in
 *  tests/life-sync.test.ts. */
import type { Payslip, PriceWatch } from './money';
import type { Person } from './phone';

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
}
export type Collection = keyof LifeData;
export const COLLECTIONS: Collection[] = [
  'people',
  'payslips',
  'priceWatches',
  'reminders',
  'pay',
  'sleep',
  'payday',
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
  const next: LifeMeta = { ...meta };
  const seen = new Set<string>();
  const records: LifeRecord[] = [];
  for (const c of COLLECTIONS)
    for (const item of data[c] as unknown[]) {
      const k = itemKey(c, item);
      if (!k) continue;
      const id = `${c}:${k}`;
      if (seen.has(id)) continue; // the same thing twice: the first one counts
      seen.add(id);
      const h = fingerprint(item);
      const m = next[id];
      if (!m || m.deleted || m.h !== h) next[id] = { h, at: now };
      records.push({ id, updatedAt: next[id]?.at ?? now, data: item });
    }
  for (const [id, m] of Object.entries(next)) {
    if (seen.has(id)) continue;
    if (!m.deleted) next[id] = { h: '', at: now, deleted: true };
    records.push({ id, updatedAt: next[id]?.at ?? now, deleted: true });
  }
  return { records, meta: next };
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
    const list = [...(data[c] as unknown[])];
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
  return (
    !!o &&
    typeof o.id === 'string' &&
    /^(people|payslips|priceWatches|reminders|pay|sleep|payday):.{1,200}$/.test(o.id) &&
    typeof o.updatedAt === 'number' &&
    Number.isFinite(o.updatedAt)
  );
}
