import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ChatStore } from '../../src/main/services/chat-store';
import { applyChatEdits, chatEditsToSend, type PhoneChat } from '../../src/shared/phone';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const chat = (over: Partial<PhoneChat> = {}): PhoneChat => ({
  id: 'p-1',
  title: 'Old name',
  research: false,
  updatedAt: 1,
  messages: [],
  ...over,
});

describe('chat renames and pins across devices', () => {
  it('takes the newer change on the PC and keeps it after a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'edits-'));
    dirs.push(dir);
    let now = 1000;
    const open = () => {
      const s = new ChatStore({ dir, persist: () => true, now: () => now });
      s.load();
      return s;
    };
    const store = open();
    const id = store.create(false).id;
    now = 2000;
    store.rename(id, 'PC name');
    store.applyEdit({ id, title: 'Older phone name', titleAt: 1500 });
    expect(store.get(id)?.title).toBe('PC name');
    now = 3000;
    store.applyEdit({ id, title: 'Newer phone name', titleAt: 2500, pinned: true, pinnedAt: 2500 });
    expect(open().get(id)).toMatchObject({ title: 'Newer phone name', pinned: true });
    expect(store.edits()).toEqual([
      { id, title: 'Newer phone name', titleAt: 2500, pinned: true, pinnedAt: 2500 },
    ]);
  });

  it('puts PC changes on the phone unless the phone changed it more recently', () => {
    const mine = [chat({ title: 'Mine', titleAt: 500 })];
    expect(applyChatEdits(mine, [{ id: 'p-1', title: 'PC', titleAt: 400 }])[0]?.title).toBe('Mine');
    const out = applyChatEdits(mine, [
      { id: 'p-1', title: 'PC', titleAt: 600, pinned: true, pinnedAt: 1 },
    ]);
    expect(out[0]).toMatchObject({ title: 'PC', pinned: true });
  });

  it('sends only what changed since the last sync', () => {
    const chats = [chat({ pinned: true, pinnedAt: 900 }), chat({ id: 'p-2', titleAt: 100 })];
    expect(chatEditsToSend(chats, 500)).toEqual([{ id: 'p-1', pinned: true, pinnedAt: 900 }]);
  });
});
