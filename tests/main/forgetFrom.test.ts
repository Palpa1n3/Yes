import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NotesStore } from '../../src/main/services/notes-store';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('forgetting memories by source', () => {
  it('forgets only that source and can be undone, keeping where they came from', () => {
    const dir = mkdtempSync(join(tmpdir(), 'forget-'));
    dirs.push(dir);
    const notes = new NotesStore({ file: join(dir, 'notes.json') });
    notes.load();
    notes.remember('I like black coffee', false, undefined, undefined, 'you');
    notes.remember('Their sister is called Amy', true, 'people', undefined, 'noticed');
    notes.remember('Plays guitar at weekends', true, 'preferences', undefined, 'noticed');
    expect(notes.forgetFrom('noticed')).toBe(2);
    expect(notes.state().memories.map((m) => m.text)).toEqual(['I like black coffee']);
    expect(notes.state().memoryArchive?.every((a) => a.why === 'forgotten')).toBe(true);
    expect(notes.forgetFrom('phone')).toBe(0);
    expect(notes.undoMemoryTidy()).toBe(2);
    expect(notes.state().memories.filter((m) => m.from === 'noticed')).toHaveLength(2);
  });
});
