import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NotesStore } from '../../src/main/services/notes-store';

describe('where a memory came from', () => {
  it('is kept, and survives a restart', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'mem-')), 'notes.json');
    const store = new NotesStore({ file });
    store.tool('remember', { fact: 'Likes tea with no sugar' });
    store.remember('Works at the depot on Mondays', true, undefined, undefined, 'phone');
    const again = new NotesStore({ file });
    again.load();
    expect(again.state().memories.map((m) => m.from)).toEqual(['chat', 'phone']);
  });
});
