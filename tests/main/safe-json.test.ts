import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJsonSafe, recoveries, recoveryNotice } from '../../src/main/services/safe-json';
import { SettingsStore } from '../../src/main/services/settings-store';
import { NotesStore } from '../../src/main/services/notes-store';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'alton-safe-json-'));
  recoveries.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('damaged data files', () => {
  it('keeps a last-good copy on every good load', () => {
    const f = join(dir, 'settings.json');
    writeFileSync(f, '{"a":1}');
    expect(readJsonSafe(f)).toEqual({ a: 1 });
    expect(readFileSync(`${f}.last-good`, 'utf8')).toBe('{"a":1}');
    expect(readJsonSafe(join(dir, 'missing.json'))).toBeNull();
    expect(recoveries).toEqual([]);
  });

  it('sets a damaged file aside and restores the last good copy', () => {
    const f = join(dir, 'notes.json');
    writeFileSync(f, '{"a":1}');
    readJsonSafe(f);
    writeFileSync(f, '{"a":'); // half a file
    expect(readJsonSafe(f, Date.UTC(2026, 10, 29, 15, 0, 0))).toEqual({ a: 1 });
    // The damaged file is kept, never deleted.
    const kept = readdirSync(dir).find((n) => n.startsWith('notes.json.damaged-'));
    expect(kept).toBe('notes.json.damaged-2026-11-29T15-00-00-000Z');
    expect(readFileSync(join(dir, kept ?? ''), 'utf8')).toBe('{"a":');
    expect(recoveries).toEqual([{ file: 'notes.json', outcome: 'last-good', movedTo: kept }]);
    expect(recoveryNotice()).toMatch(/your notes, lists and memories was damaged, so I restored/);
  });

  it('starts empty only when there is no good copy, and says so', () => {
    const f = join(dir, 'timers.json');
    writeFileSync(f, 'not json');
    expect(readJsonSafe(f)).toBeNull();
    expect(recoveries[0]?.outcome).toBe('empty');
    expect(recoveryNotice()).toMatch(/your timers was damaged and there was no good copy/);
    expect(recoveryNotice([])).toBe('');
  });

  it('settings survive a damaged file (before: everything reset to defaults)', () => {
    const f = join(dir, 'settings.json');
    const a = new SettingsStore(f);
    a.load();
    a.set({ userName: 'Jack', initiativeLevel: 3 });
    a.saveNow();
    new SettingsStore(f).load(); // a good load keeps the copy
    writeFileSync(f, '{"userName": "Ja'); // damaged
    const b = new SettingsStore(f).load();
    expect(b.userName).toBe('Jack');
    expect(b.initiativeLevel).toBe(3);
    expect(readdirSync(dir).some((n) => n.startsWith('settings.json.damaged-'))).toBe(true);
  });

  it('notes and memories survive a damaged file', () => {
    const f = join(dir, 'notes.json');
    const a = new NotesStore({ file: f } as ConstructorParameters<typeof NotesStore>[0]);
    a.load();
    a.apply({ op: 'remember', text: 'My test pet is called Biscuit' });
    a.apply({ op: 'addItems', list: 'Shopping', items: ['milk'] });
    (a as unknown as { saveNow?: () => void }).saveNow?.();
    expect(existsSync(f)).toBe(true);
    new NotesStore({ file: f } as ConstructorParameters<typeof NotesStore>[0]).load();
    writeFileSync(f, '{"lists": [');
    const b = new NotesStore({ file: f } as ConstructorParameters<typeof NotesStore>[0]);
    b.load();
    const s = b.state();
    expect(s.memories.map((m) => m.text)).toContain('My test pet is called Biscuit');
    expect(s.lists.find((l) => l.name === 'Shopping')?.items.map((i) => i.text)).toEqual(['milk']);
  });
});
