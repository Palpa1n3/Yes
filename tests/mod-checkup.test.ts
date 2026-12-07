import { describe, expect, it } from 'vitest';
import {
  checkupHeadline,
  compatIssues,
  cyberpunkCheck,
  minecraftCheck,
  rdr2Check,
  sotfCheck,
} from '@shared/mod-checkup';
import type { CompatReport } from '@shared/compat';
import type { Rdr2Status } from '@shared/rdr2';
import type { SotfStatus } from '@shared/sotf';

const rdr = (o: Partial<Rdr2Status>): Rdr2Status => ({
  found: true,
  dir: '',
  store: 'steam',
  running: false,
  scriptHook: true,
  asiLoader: true,
  lml: false,
  scriptHookOutdated: false,
  writable: true,
  onlineReady: true,
  mods: [],
  ...o,
});

describe('mod check-up', () => {
  it('skips games that are not there', () => {
    expect(rdr2Check(rdr({ found: false }))).toBeNull();
    expect(sotfCheck({ found: false } as SotfStatus)).toBeNull();
  });

  it('does not count reminders as faults', () => {
    expect(rdr2Check(rdr({ running: true, onlineReady: false }))?.issues).toEqual([]);
  });

  it('calls a mod that cannot load a problem', () => {
    const c = rdr2Check(
      rdr({
        scriptHook: false,
        mods: [{ id: 'a', kind: 'asi', name: 'A', file: 'a.asi', enabled: true }],
      }),
    );
    expect(c?.issues[0]).toMatchObject({ level: 'problem' });
  });

  it('sorts Minecraft problems ahead of log warnings', () => {
    const c = minecraftCheck('Main', {
      error: '',
      problems: [
        { kind: 'log', file: '', modId: '', text: 'log line' },
        { kind: 'missing', file: 'a.jar', modId: 'a', text: 'A needs B' },
      ],
    });
    expect(c.issues.map((i) => i.level)).toEqual(['problem', 'warning']);
  });

  it('reports Cyberpunk missing requirements and says what it could not check', () => {
    const c = cyberpunkCheck({
      launch: null,
      deps: {
        missing: [{ name: 'RED4ext', neededBy: ['Radio'], saved: false }],
        error: 'No Nexus key.',
      },
      moves: 0,
    });
    expect(c.issues[0]?.text).toContain('RED4ext');
    expect(c.missed).toContain('No Nexus key.');
  });

  it('keeps only real faults from a mod page check', () => {
    const r = {
      findings: [
        { kind: 'same', ok: false, sure: 'verified', text: 'already there', source: '' },
        { kind: 'needs', ok: false, sure: 'verified', text: 'needs SKSE', source: '' },
        { kind: 'version', ok: true, sure: 'verified', text: 'fits', source: '' },
        { kind: 'clash', ok: null, sure: 'unknown', text: 'maybe', source: '' },
      ],
    } as unknown as CompatReport;
    expect(compatIssues('Mod', r)).toEqual([{ level: 'problem', text: 'Mod: needs SKSE' }]);
  });

  it('never claims more than "no problems found"', () => {
    expect(checkupHeadline([{ game: 'X', checked: 'x', issues: [] }])).toBe(
      '1 game checked: no problems found.',
    );
  });
});
