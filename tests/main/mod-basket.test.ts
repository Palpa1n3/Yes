import { describe, expect, it } from 'vitest';
import { modIdFromUrl, pickFile } from '@shared/basket';
import type { ModDetails, ModFileInfo } from '@shared/mod-sources';
import { resolveBasket } from '../../src/main/services/mod-basket';

const file = (id: string, over: Partial<ModFileInfo> = {}): ModFileInfo => ({
  id,
  name: `${id}.jar`,
  version: '1',
  kind: 'main',
  ...over,
});
const mod = (id: string, over: Partial<ModDetails> = {}): ModDetails => ({
  source: 'modrinth',
  id,
  name: `Mod ${id}`,
  summary: '',
  author: '',
  url: `https://modrinth.com/mod/${id}`,
  description: '',
  files: [file(`${id}-f`)],
  requires: [],
  images: [],
  tags: [],
  ...over,
});

describe('basket', () => {
  it('reads a mod id from its page link', () => {
    expect(modIdFromUrl('nexus', 'https://www.nexusmods.com/raft/mods/123?tab=files')).toBe('123');
    expect(modIdFromUrl('modrinth', 'https://modrinth.com/mod/fabric-api')).toBe('fabric-api');
    expect(modIdFromUrl('nexus', 'https://example.com/x')).toBe('');
  });

  it('picks the file for your version and loader, else the main one, never an old one', () => {
    const files = [
      file('old', { kind: 'old', gameVersions: ['1.21'], loaders: ['fabric'] }),
      file('opt', { kind: 'optional' }),
      file('fit', { gameVersions: ['1.21'], loaders: ['fabric'] }),
      file('main'),
    ];
    expect(pickFile(files, '1.21', 'fabric')?.id).toBe('fit');
    expect(pickFile(files.filter((f) => f.id !== 'fit'))?.id).toBe('main');
    expect(pickFile([file('o', { kind: 'old' })])).toBeUndefined();
  });

  it('adds what the picks need (two levels), marks what you have, and lists unmatched needs', async () => {
    const all: Record<string, ModDetails> = {
      a: mod('a', {
        requires: [
          { name: 'Lib B', id: 'b' },
          { name: 'Some Program' },
          { name: 'Already Have Lib', id: 'own' },
        ],
      }),
      b: mod('b', { requires: [{ name: 'Lib C', url: 'https://modrinth.com/mod/c' }] }),
      c: mod('c'),
      own: mod('own', { name: 'Already Have Lib' }),
    };
    const p = await resolveBasket(
      {
        details: async (_s, id) => all[id] ?? Promise.reject(new Error('x')),
        installed: ['Already Have Lib'],
      },
      [{ source: 'modrinth', id: 'a' }],
    );
    expect(p.entries.map((e) => [e.id, e.role, e.have ?? false])).toEqual([
      ['a', 'chosen', false],
      ['b', 'needed', false],
      ['own', 'needed', true],
      ['c', 'needed', false],
    ]);
    expect(p.entries.find((e) => e.id === 'c')?.neededBy).toBe('Mod b');
    expect(p.unresolved).toEqual([{ name: 'Some Program', neededBy: 'Mod a' }]);
    expect(p.message).toMatch(/3 to download, 2 of them needed/);
  });

  it('counts a mod once when picked and also needed, and survives a mod that can’t be read', async () => {
    const p = await resolveBasket(
      {
        details: async (_s, id) =>
          id === 'a'
            ? mod('a', {
                requires: [
                  { name: 'B', id: 'b' },
                  { name: 'Gone', id: 'gone' },
                ],
              })
            : id === 'b'
              ? mod('b')
              : Promise.reject(new Error('404')),
        installed: [],
      },
      [
        { source: 'modrinth', id: 'a' },
        { source: 'modrinth', id: 'b' },
      ],
    );
    expect(p.entries.map((e) => [e.id, e.role])).toEqual([
      ['a', 'chosen'],
      ['b', 'chosen'],
    ]);
    expect(p.unresolved).toEqual([{ name: 'gone', neededBy: 'Mod a' }]);
  });
});
