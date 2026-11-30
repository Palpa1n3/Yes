// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Rdr2Installed, Rdr2Preview, Rdr2Status } from '@shared/rdr2';
import type { ModHit } from '@shared/rdr2-install';

vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => '' } }));

const nexus = (modId: number, name: string, version = '1.0', endorsements = 1000): ModHit => ({
  source: 'nexus',
  modId,
  name,
  version,
  endorsements,
  summary: '',
  author: '',
});
const NEXUS: Record<number, ModHit> = {
  233: nexus(233, 'Rampage Trainer', '1.6.9', 63000),
  565: nexus(565, 'RDR2 Enhanced Visual Settings'),
  1549: nexus(1549, 'Vestigia'),
  1557: nexus(1557, 'Dynamic Seasons', '2.0'),
  842: nexus(842, 'Better Horses', '1.1'),
};
const search = async (q: { name?: string; id?: number; repo?: string }): Promise<ModHit[]> => {
  if (q.repo !== undefined)
    return q.repo
      ? [
          {
            source: 'github',
            modId: 0,
            repo: q.repo,
            name: 'ScriptHookRDR2DotNet-V2',
            version: 'v1.0.5.1',
            endorsements: 0,
            summary: '',
            author: 'Halen84',
          },
        ]
      : [];
  if (q.id) return NEXUS[q.id] ? [NEXUS[q.id] as ModHit] : [];
  return Object.values(NEXUS).filter((h) =>
    h.name.toLowerCase().includes((q.name ?? '').toLowerCase()),
  );
};

const status = (): Rdr2Status => ({
  found: true,
  dir: 'D:\\RDR2',
  store: 'rockstar',
  running: false,
  scriptHook: true,
  asiLoader: true,
  lml: true,
  scriptHookOutdated: false,
  onlineReady: false,
  writable: true,
  mods: [
    { id: 'asi:Rampage.asi', kind: 'asi', name: 'Rampage', file: 'Rampage.asi', enabled: true },
    {
      id: 'lml:Seasons',
      kind: 'lml',
      name: 'Dynamic Seasons',
      file: 'Seasons',
      enabled: true,
      version: '1.0',
    },
  ],
});

const preview = (id: string, same = false): Rdr2Preview => ({
  id,
  name: id,
  kind: 'asi',
  files: ['x.asi'],
  replaces: [],
  skipped: [],
  hints: [],
  missing: [],
  source: 'Checked',
  same: same ? ['x.asi'] : [],
});

function fakeInstaller(records: Rdr2Installed[] = []) {
  return {
    installed: () => records,
    isPremium: vi.fn(async () => true),
    fromNexus: vi.fn(async (id: number) => ({
      result: { ok: true, message: '' },
      preview: preview(`n${id}`),
    })),
    fromGitHub: vi.fn(async (repo: string) => ({
      result: { ok: true, message: '' },
      preview: preview(repo),
    })),
    getScriptHook: vi.fn(async () => ({
      result: { ok: true, message: '' },
      preview: preview('sh'),
    })),
    scriptHookInfo: vi.fn(async () => ({
      installed: '1.0.1491.17',
      latest: '1.0.1491.17',
      released: '',
      newer: false,
    })),
    install: vi.fn(async () => ({ ok: true, message: 'Done.' })),
    cancel: vi.fn(),
    openNexusFiles: vi.fn(),
    prepare: vi.fn(),
    githubLatest: vi.fn(),
  };
}

const LIST = `Must have:
Scripthook http://www.dev-c.com/rdr2/scripthookrdr2
Trainer https://www.nexusmods.com/reddeadredemption2/mods/233
Asi loader
https://www.rdr2mods.com/downloads/rdr2/tools/9-rdr-2-asi-loader/
RDR2 Enhanced Visual Settings
https://www.nexusmods.com/reddeadredemption2/mods/565 or
Vestigia
https://www.nexusmods.com/reddeadredemption2/mods/1549
Dynamic Seasons
https://www.nexusmods.com/reddeadredemption2/mods/1557
Better Horses
https://www.nexusmods.com/reddeadredemption2/mods/842
Community ScriptHookRDR2 .NET
https://github.com/Halen84/ScriptHookRDR2DotNet-V2`;

async function make(records: Rdr2Installed[] = []) {
  const { Rdr2Batch } = await import('../../src/main/services/rdr2-batch');
  const inst = fakeInstaller(records);
  const b = new Rdr2Batch(inst as never, {
    status: async () => status(),
    log: () => undefined,
    search,
  });
  return { b, inst };
}
const state = (v: { items: Array<{ text: string; state: string }> }, t: string) =>
  v.items.find((i) => i.text === t)?.state;

describe('setting up a list of RDR2 mods', () => {
  it('finds each one, knows what you already have, and picks one of each "or"', async () => {
    const { b } = await make();
    const v = await b.find(LIST);
    expect(state(v, 'Scripthook')).toBe('have'); // newest Script Hook already there
    expect(state(v, 'Trainer')).toBe('have'); // Rampage.asi is in the game
    expect(state(v, 'Dynamic Seasons')).toBe('have'); // the LML mod of that name
    expect(state(v, 'Asi loader')).toBe('by-hand'); // rdr2mods.com: not a download source
    expect(state(v, 'RDR2 Enhanced Visual Settings')).toBe('found');
    expect(state(v, 'Vestigia')).toBe('choice'); // the other side of the "or"
    expect(state(v, 'Better Horses')).toBe('found');
    expect(state(v, 'Community ScriptHookRDR2 .NET')).toBe('found'); // a GitHub link is the owner's pick
  });

  it('gets the chosen ones (Nexus and GitHub), skips identical files, installs on one yes', async () => {
    const { b, inst } = await make();
    await b.find(LIST);
    inst.fromNexus.mockImplementation(async (id: number) => ({
      result: { ok: true, message: '' },
      preview: preview(`n${id}`, id === 842), // Better Horses: exactly the same files already there
    }));
    b.start();
    await vi.waitFor(() => expect(b.view().running).toBe(false));
    const v = b.view();
    expect(inst.fromNexus).toHaveBeenCalledWith(565);
    expect(inst.fromNexus).not.toHaveBeenCalledWith(1549);
    expect(inst.fromGitHub).toHaveBeenCalledWith('Halen84/ScriptHookRDR2DotNet-V2');
    expect(state(v, 'Better Horses')).toBe('have');
    expect(inst.install).not.toHaveBeenCalled(); // nothing installs before the yes
    const done = await b.installAll();
    expect(inst.install).toHaveBeenCalledTimes(2);
    expect(done.result.message).toMatch(/^2 mods set up/);
  });

  it('offers updates for what Alton installed when Nexus has a newer version', async () => {
    const { b, inst } = await make([
      {
        name: 'Better Horses',
        at: 1,
        source: '',
        files: ['lml/Better Horses/install.xml'],
        replaced: [],
        modId: 842,
        version: '1.0',
      },
    ]);
    const v = await b.checkUpdates();
    const bh = v.items.find((i) => i.text === 'Better Horses');
    expect(bh).toMatchObject({ state: 'update', have: '1.0', latest: '1.1' });
    expect(v.items.find((i) => i.text === 'Script Hook RDR2')?.state).toBe('have');
    expect(inst.install).not.toHaveBeenCalled();
  });
});
