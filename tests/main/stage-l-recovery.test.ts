/** Stage L: Alton's data after a crash or power cut mid-save, and over a long stretch of use. */
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { putRecord, removeRecord } from '@shared/life-edit';
import type { StoredMessage } from '@shared/types';
import { shiftKey, type Shift } from '@shared/shifts';
import { writeFileAtomic } from '../../src/main/services/atomic';
import { ChatStore } from '../../src/main/services/chat-store';
import { DataBackup } from '../../src/main/services/data-backup';
import { LifeStore } from '../../src/main/services/life-store';
import { recoveries } from '../../src/main/services/safe-json';
import { readList, writeList } from '../../src/main/services/toolbox';

const dir = () => mkdtempSync(join(tmpdir(), 'arc-rec-'));
const shift = (day: number): Shift => {
  const d = new Date(Date.now() + day * 86_400_000).toISOString().slice(0, 10);
  return { start: `${d}T09:00`, end: `${d}T17:00`, title: 'Work' };
};

describe('after a crash or power cut', () => {
  beforeEach(() => {
    recoveries.length = 0;
  });

  it('keeps the old file when a save stopped before the rename', () => {
    const file = join(dir(), 'list.json');
    writeFileAtomic(file, '[1]');
    writeFileSync(`${file}.tmp`, '[1,2'); // cut off half-way through the next save
    expect(readList(file)).toEqual([1]);
    writeList(file, [1, 2]);
    expect(readList(file)).toEqual([1, 2]);
    expect(existsSync(`${file}.tmp`)).toBe(false);
  });

  it('restores a damaged list from its last good copy instead of starting empty', () => {
    const file = join(dir(), 'projects.json');
    writeList(file, [{ id: 'a' }]);
    expect(readList(file)).toHaveLength(1);
    writeFileSync(file, '\0\0\0\0'); // what a power cut can leave
    expect(readList(file)).toEqual([{ id: 'a' }]);
    expect(recoveries.at(-1)?.outcome).toBe('last-good');
  });

  it('puts damaged life records back from the daily backup', () => {
    const data = dir();
    const file = join(data, 'life.json');
    const life = new LifeStore(file);
    life.merge([putRecord('shifts', shift(1), Date.now())]);
    expect(new DataBackup(data).daily()).not.toBeNull();
    writeFileSync(file, '{"shifts:');
    expect(new DataBackup(data).recoverDamaged().map((f) => f.file)).toEqual(['life.json']);
    expect(new LifeStore(file).items('shifts')).toHaveLength(1);
    expect(readdirSync(data).some((f) => f.startsWith('life.json.damaged-'))).toBe(true);
  });
});

describe('over a long stretch of use', () => {
  it('keeps life records right and bounded through months of changes and restarts', () => {
    const file = join(dir(), 'life.json');
    let life = new LifeStore(file);
    const start = Date.now() - 1_000_000;
    for (let i = 0; i < 600; i++) {
      const s = shift((i % 39) + 1);
      const rec =
        i % 5 === 4
          ? removeRecord('shifts', shiftKey(s), start + i)
          : putRecord('shifts', s, start + i);
      life.merge([rec]);
      if (i % 100 === 99) life = new LifeStore(file); // a restart
    }
    // One record per day, however many times it changed; the removed ones stay removed.
    expect(life.records()).toHaveLength(39);
    const gone = life.records().filter((r) => r.deleted).length;
    expect(life.items('shifts')).toHaveLength(39 - gone);
    expect(gone).toBeGreaterThan(0);
    expect(readFileSync(file, 'utf8').length).toBeLessThan(20_000);
  });

  it('stays quick and intact with a long chat history', () => {
    const chats = new ChatStore({ dir: join(dir(), 'chats'), persist: () => true });
    chats.load();
    const id = chats.create().id;
    const messages = Array.from({ length: 400 }, (_, i) => ({
      id: `m${i}`,
      role: i % 2 ? ('assistant' as const) : ('user' as const),
      text: `message ${i} `.repeat(20),
      timestamp: i,
    })) as StoredMessage[];
    const t = performance.now();
    for (let n = 1; n <= 40; n++) chats.save(id, messages.slice(0, n * 10));
    expect(performance.now() - t).toBeLessThan(5000);
    expect(chats.messages(id).length).toBeGreaterThan(0);
  });
});
