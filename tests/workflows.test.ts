import { describe, expect, it } from 'vitest';
import {
  addWorkflow,
  agentHints,
  agentSteps,
  fromAgent,
  fromResearch,
  researchHint,
  similarWorkflows,
  sourceSites,
} from '@shared/workflows';

describe('learning from how tasks went', () => {
  it('keeps the useful steps of an Agent Mode task', () => {
    expect(
      agentSteps([
        'Task: rename the photos',
        'Opened File Explorer',
        'Asking to: rename 30 files',
        'Approved',
        'Opened File Explorer',
        'Renamed IMG_001 to 2026-11-01',
      ]),
    ).toEqual(['Opened File Explorer', 'Renamed IMG_001 to 2026-11-01']);
  });

  it('learns from research only when the result checked out well, keeping its sources', () => {
    const text = 'See https://www.rtings.com/a and https://rtings.com/b and https://example.test/x';
    expect(sourceSites(text)).toEqual(['rtings.com', 'example.test']);
    const base = { id: 'w', goal: 'budget keyboards', text, issues: [] as string[], at: 1 };
    expect(fromResearch({ ...base, confidence: 'high' })?.sources).toEqual([
      'rtings.com',
      'example.test',
    ]);
    expect(fromResearch({ ...base, confidence: 'medium' })).not.toBeNull();
    expect(fromResearch({ ...base, confidence: 'medium', issues: ['price is old'] })).toBeNull();
    expect(fromResearch({ ...base, confidence: 'low' })).toBeNull();
    expect(fromResearch({ ...base, text: 'no links', confidence: 'high' })).toBeNull();
  });

  it('finds similar earlier tasks, worked ones first, and turns them into hints', () => {
    let list = addWorkflow(
      [],
      fromAgent({
        id: 'a',
        task: 'Rename the holiday photos in Downloads by date',
        log: ['Opened File Explorer', 'Sorted by date taken', 'Renamed the files'],
        success: true,
        summary: 'Renamed 30 photos.',
        at: 1,
      }),
    );
    list = addWorkflow(
      list,
      fromAgent({
        id: 'b',
        task: 'Rename the wedding photos in Pictures by date',
        log: ['Opened Photos'],
        success: false,
        summary: 'Photos could not rename files.',
        at: 2,
      }),
    );
    const found = similarWorkflows(list, 'rename my photos by the date', 'agent');
    expect(found.map((w) => w.id)).toEqual(['a', 'b']);
    expect(agentHints(found)).toEqual([
      'A similar task worked before ("Rename the holiday photos in Downloads by date"): Opened File Explorer → Sorted by date taken → Renamed the files. Use it as a guide; the screen may differ now.',
      'A similar task failed before ("Rename the wedding photos in Pictures by date"): Photos could not rename files. Try a different way this time.',
    ]);
    expect(similarWorkflows(list, 'order a pizza', 'agent')).toEqual([]);
    // The same task again replaces the old record (keeping how often it was used).
    const again = addWorkflow(
      list.map((w) => (w.id === 'a' ? { ...w, uses: 3 } : w)),
      fromAgent({
        id: 'c',
        task: 'Rename the holiday photos in Downloads by date',
        log: ['Used PowerRename'],
        success: true,
        summary: 'Quicker this time.',
        at: 3,
      }),
    );
    expect(again.map((w) => [w.id, w.uses])).toEqual([
      ['c', 3],
      ['b', 0],
    ]);
    expect(
      researchHint([
        {
          ...fromResearch({
            id: 'r',
            goal: 'x',
            text: 'https://rtings.com/a',
            confidence: 'high',
            issues: [],
            at: 1,
          })!,
        },
      ]),
    ).toBe(
      '\n\nFor similar questions before, these sources gave good, checked answers: rtings.com. Use them where they fit, alongside others.',
    );
    expect(researchHint([])).toBe('');
  });
});
