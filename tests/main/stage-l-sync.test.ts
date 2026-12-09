import { LifeStore } from '../../src/main/services/life-store';
import { ShiftStore } from '../../src/main/services/shift-store';
import { UsageTracker } from '../../src/main/services/usage-tracker';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { editRecords, putRecord, removeRecord } from '@shared/life-edit';
import { shiftKey, withWas, type Shift } from '@shared/shifts';
import { makePhoneRoutes } from '../../src/main/ipc/remote-api';
import { ChatStore } from '../../src/main/services/chat-store';
import { NotesStore } from '../../src/main/services/notes-store';
import type { MainContext } from '../../src/main/context';
import { DEFAULT_SETTINGS } from '@shared/types';

function setup() {
  const chats = new ChatStore({
    dir: join(mkdtempSync(join(tmpdir(), 'arc-ph-')), 'chats'),
    persist: () => true,
  });
  chats.load();
  const notes = new NotesStore({});
  const command = vi.fn();
  const timers: Array<{ id: string; label: string }> = [];
  const ctx = {
    command,
    audit: { add: vi.fn() },
    shifts: new ShiftStore(),
    life: new LifeStore(),
    usage: new UsageTracker({ budget: () => 2, action: () => 'pause-all' }),
    settings: { get: () => ({ ...DEFAULT_SETTINGS, screenAware: false }) },
    timers: {
      list: () => timers,
      add: (m: number, label: string) => timers.push({ id: `t${m}`, label }),
      cancel: (id: string) =>
        timers.splice(
          timers.findIndex((t) => t.id === id),
          1,
        ),
    },
    startAgent: vi.fn(),
    pauseAgent: vi.fn(),
  } as unknown as MainContext;
  const execute = vi.fn(async () => ({
    commandId: 'x',
    status: 'success' as const,
    message: 'Paused',
    timestamp: 0,
  }));
  const api = makePhoneRoutes(ctx, {
    chats,
    notes,
    routines: () => [],
    execute,
    live: async () => Buffer.from([1]),
    screens: () => [{ id: 1, label: 'Screen 1 (main)', current: true }],
    projectStatus: () => ({ ready: false, dir: '' }),
    projectUpdate: vi.fn(async () => ({ ok: true, log: '' })),
    input: vi.fn(async () => undefined),
    screenshot: async () => null,
    macs: () => ['AA:BB:CC:DD:EE:FF'],
    sleep: vi.fn(),
  });
  // As in the app: shifts follow the Life records once the phone keeps its rota there.
  ctx.shifts.follow(ctx.life);
  const call = (m: string, p: string, body: Record<string, unknown> = {}, q = '') =>
    api.route(m, p, body, new URLSearchParams(q));
  return { api, call, chats, command, execute, ctx, notes };
}

type Sync = { json: { payload: { life: Array<{ id: string; deleted?: boolean; data?: Shift }> } } };
const pull = async (call: ReturnType<typeof setup>['call']): Promise<Sync['json']['payload']> =>
  ((await call('GET', '/api/sync', {}, 'pc=http://192.168.1.5:47615')) as Sync).json.payload;

describe('Stage L: phone and PC sync, both ways', () => {
  const day = '2026-12-20';
  const rota: Shift = { title: 'Work', start: `${day}T11:00`, end: `${day}T15:00` };

  it('a shift made on the phone reaches the PC, and the PC’s edit and removal reach the phone', async () => {
    const { call, ctx } = setup();
    // Phone → PC
    const sent = putRecord('shifts', rota, 1000);
    await call('POST', '/api/import', {
      data: { v: 1, chats: [], memories: [], listItems: [], life: [sent] },
    });
    expect(ctx.shifts.all().map(shiftKey)).toEqual([shiftKey(rota)]);
    // PC edits it (finish at 17:00): the phone sees the new one and the old one gone.
    const edited = withWas(rota, { ...rota, end: `${day}T17:00`, by: 'pc' });
    const r = editRecords('shifts', edited, shiftKey(rota), 2000);
    if ('error' in r) throw new Error(r.error);
    ctx.life.merge(r.records);
    let life = (await pull(call)).life;
    const live = life.filter((x) => x.id.startsWith('shifts:') && !x.deleted);
    expect(live.map((x) => x.data?.end)).toEqual([`${day}T17:00`]);
    expect(live[0]?.data?.was).toBe(shiftKey(rota)); // remembered for the next rota read
    expect(life.find((x) => x.id === `shifts:${shiftKey(rota)}`)?.deleted).toBe(true);
    // PC removes it: the phone is told.
    ctx.life.merge([removeRecord('shifts', shiftKey(edited), 3000)]);
    life = (await pull(call)).life;
    expect(life.filter((x) => x.id.startsWith('shifts:') && !x.deleted)).toEqual([]);
    expect(ctx.shifts.all()).toEqual([]);
  });

  it('the newer change wins, whichever side made it', async () => {
    const { call, ctx } = setup();
    ctx.life.merge([putRecord('shifts', { ...rota, title: 'Work – Cafe' }, 5000)]);
    // An older copy arriving late from the phone must not undo the PC's change.
    await call('POST', '/api/import', {
      data: {
        v: 1,
        chats: [],
        memories: [],
        listItems: [],
        life: [putRecord('shifts', rota, 1000)],
      },
    });
    expect(ctx.shifts.all().map((s) => s.title)).toEqual(['Work – Cafe']);
    // A newer one from the phone does replace it.
    await call('POST', '/api/import', {
      data: {
        v: 1,
        chats: [],
        memories: [],
        listItems: [],
        life: [putRecord('shifts', { ...rota, title: 'Late' }, 9000)],
      },
    });
    expect(ctx.shifts.all().map((s) => s.title)).toEqual(['Late']);
  });

  it('chats and lists made on either side show on the other', async () => {
    const { call, notes } = setup();
    await call('POST', '/api/import', {
      data: {
        v: 1,
        chats: [
          {
            id: 'p1',
            title: 'Hi',
            research: false,
            updatedAt: 1,
            messages: [{ role: 'user', text: 'hello', at: 1 }],
          },
        ],
        memories: ['Likes tea'],
        listItems: [{ list: 'Shopping', text: 'milk' }],
      },
    });
    notes.addItems('Shopping', ['bread']);
    const p = (await call('GET', '/api/sync', {}, 'pc=x')) as {
      json: {
        payload: {
          chats: Array<{ id: string }>;
          memories: string[];
          lists: Array<{ name: string; items: Array<{ text: string }> }>;
        };
      };
    };
    expect(p.json.payload.chats.map((c) => c.id)).toContain('p1');
    expect(p.json.payload.memories).toContain('Likes tea');
    const shopping = p.json.payload.lists.find((l) => l.name === 'Shopping');
    expect(shopping?.items.map((i) => i.text).sort()).toEqual(['bread', 'milk']);
  });

  it('sending the same thing twice changes nothing', async () => {
    const { call, ctx } = setup();
    const data = {
      v: 1,
      chats: [],
      memories: ['A fact'],
      listItems: [],
      life: [putRecord('shifts', rota, 1000)],
    };
    await call('POST', '/api/import', { data });
    const same = async (): Promise<string> => JSON.stringify({ ...(await pull(call)), at: 0 });
    const first = await same();
    await call('POST', '/api/import', { data });
    expect(await same()).toBe(first);
    expect(ctx.shifts.all()).toHaveLength(1);
  });

  it('never puts a key, token or password in what the phone is sent', async () => {
    const { call } = setup();
    const text = JSON.stringify(await pull(call));
    expect(text).not.toMatch(
      /sk-ant|api[_-]?key|secret|password|bearer|refresh_token|access_token/i,
    );
    const names: string[] = [];
    JSON.parse(text, (k, v) => (names.push(k), v));
    expect(names.filter((k) => /key|token|secret|pass/i.test(k))).toEqual([]);
  });

  it('survives junk from the phone without storing it', async () => {
    const { call, ctx } = setup();
    for (const data of [
      null,
      5,
      'x',
      { v: 2 },
      { v: 1, life: 'no' },
      { v: 1, life: [{ id: 'shifts:evil', data: { start: 'x' } }, null, 7] },
    ])
      await call('POST', '/api/import', { data });
    expect(ctx.shifts.all()).toEqual([]);
  });
});
