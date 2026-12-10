import { LifeStore } from '../../src/main/services/life-store';
import { ShiftStore } from '../../src/main/services/shift-store';
import { UsageTracker } from '../../src/main/services/usage-tracker';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { applyMemoryOps, dropChats, type SyncFromPc, type SyncToPc } from '@shared/phone';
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
  return { call, chats, command, notes };
}

const pull = async (call: ReturnType<typeof setup>['call']): Promise<SyncFromPc> =>
  (
    (await call('GET', '/api/sync', {}, 'pc=http://192.168.1.5:47615')) as {
      json: { payload: SyncFromPc };
    }
  ).json.payload;
const push = (call: ReturnType<typeof setup>['call'], more: Partial<SyncToPc>) =>
  call('POST', '/api/import', {
    data: { v: 1, chats: [], memories: [], listItems: [], ...more },
  });
const phoneChat = (at: number) => ({
  id: 'ph1',
  title: 'Dinner',
  research: false,
  updatedAt: at,
  messages: [{ role: 'user' as const, text: `message at ${at}`, at }],
});

describe('Sync respects deletions and edits', () => {
  it('a memory deleted on the phone is forgotten on the PC, and only that one', async () => {
    const { call, notes } = setup();
    notes.remember('Likes tea');
    notes.remember('Likes tea with oat milk in the morning at work');
    await push(call, { memoryOps: [{ text: 'Likes tea' }] });
    expect(notes.memoryTexts()).toEqual(['Likes tea with oat milk in the morning at work']);
    expect((await pull(call)).drops).toBe(true);
  });

  it('a memory edited on the phone is changed in place, keeping its project', async () => {
    const { call, notes } = setup();
    notes.remember('The van is blue', false, undefined, 'Van');
    await push(call, {
      memoryOps: [{ text: '[Van] The van is blue', to: '[Van] The van is red' }],
    });
    // The reworded one is also in the phone's new additions: it mustn't be added twice.
    await push(call, { memories: ['[Van] The van is red'] });
    expect(notes.memoryTexts()).toEqual(['[Van] The van is red']);
    expect(notes.state().memories[0]?.project).toBe('Van');
  });

  it('waiting phone changes stay on top of what the PC sends', () => {
    expect(
      applyMemoryOps(['a', 'b', 'c'], [{ text: 'a' }, { text: 'b', to: 'B' }, { text: 'zz' }]),
    ).toEqual(['B', 'c']);
  });

  it('a chat deleted on the phone is deleted on the PC and does not come back', async () => {
    const { call, chats } = setup();
    await push(call, { chats: [phoneChat(1000)] });
    await push(call, { chatDrops: ['ph1'] });
    expect(chats.state().chats.map((c) => c.phoneId)).not.toContain('ph1');
    expect((await pull(call)).chats.map((c) => c.id)).not.toContain('ph1');
  });

  it('a chat deleted on the PC is reported to the phone, by the id the phone knows', async () => {
    const { call, chats } = setup();
    await push(call, { chats: [phoneChat(1000)] });
    const own = chats.create();
    const mine = chats.state().chats.find((c) => c.phoneId === 'ph1')!;
    chats.remove(mine.id);
    chats.remove(own.id);
    const ids = (await pull(call)).deletedChats?.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['ph1', own.id]));
  });

  it('an old copy sent again does not undo a PC deletion, but new messages are kept', async () => {
    const { call, chats } = setup();
    const find = () => chats.state().chats.find((c) => c.phoneId === 'ph1');
    await push(call, { chats: [phoneChat(1000)] });
    chats.remove(find()!.id);
    await push(call, { chats: [phoneChat(1000)] });
    expect(find()).toBeUndefined();
    await push(call, { chats: [phoneChat(Date.now() + 60_000)] });
    expect(find()).toBeDefined();
    expect((await pull(call)).deletedChats?.map((d) => d.id)).not.toContain('ph1');
  });

  it('the phone removes chats the PC deleted, unless it has newer messages', () => {
    const chats = [phoneChat(1000), { ...phoneChat(9000), id: 'ph2' }];
    expect(
      dropChats(chats, [
        { id: 'ph1', at: 5000 },
        { id: 'ph2', at: 5000 },
      ]).map((c) => c.id),
    ).toEqual(['ph2']);
  });

  it('the same message sent twice is only asked once', async () => {
    const { call, command } = setup();
    const body = { text: 'hello', chatId: '', sendId: 'abc' };
    const a = (await call('POST', '/api/send', body)) as { json: { jobId: string } };
    const b = (await call('POST', '/api/send', body)) as { json: { jobId: string } };
    expect(b.json.jobId).toBe(a.json.jobId);
    expect(command).toHaveBeenCalledTimes(1);
  });
});
