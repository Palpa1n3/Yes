import { describe, expect, it } from 'vitest';
import { advanceBig, bigBrief, newBig } from '@shared/big-project';
import { projectFiles } from '@shared/project-files';
import { MAX_SOURCE_CHARS, sourcesBlock, takeSources } from '@shared/project-sources';

describe('your own files for a project', () => {
  it('takes up to three, shares the room and says what was left out', () => {
    const r = takeSources([
      { name: 'long.txt', text: 'a'.repeat(50_000) },
      { name: 'empty.txt', text: '  ' },
      { name: 'photo.txt', text: 'x\u0000y' },
      { name: 'short.md', text: 'hello' },
      { name: 'other.csv', text: 'b'.repeat(50_000) },
      { name: 'fourth.txt', text: 'more' },
    ]);
    expect(r.picked.map((p) => p.name)).toEqual(['long.txt', 'short.md', 'other.csv']);
    expect(r.picked.map((p) => p.cut)).toEqual([true, false, true]);
    expect(r.sources.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(MAX_SOURCE_CHARS);
    expect(r.sources[1]?.text).toBe('hello');
    expect(r.left).toEqual(['empty.txt', 'photo.txt', 'fourth.txt']);
  });

  it('reaches every step, marked as material, and fits in the task', () => {
    const sources = takeSources([{ name: 'mine.txt', text: 'z'.repeat(20_000) }]).sources;
    let big = { ...newBig(), sources };
    expect(bigBrief('Goal', big).context).toContain('--- mine.txt ---');
    big = advanceBig(big, 'Goal', Array(5).fill('STEP | writer | part').join('\n'))
      .big as typeof big;
    for (let i = 0; i < 5; i++) big = advanceBig(big, 'Goal', 'r'.repeat(8000)).big as typeof big;
    for (const stage of ['work', 'review', 'write'] as const) {
      const brief = bigBrief('Goal', { ...big, stage, at: 4 }).context;
      expect(brief).toContain('--- end of mine.txt ---');
      expect(brief.length).toBeLessThan(40_000);
    }
    expect(projectFiles('Goal', big, 'active')[0]?.text).toContain('Your files used: mine.txt.');
  });

  it('adds nothing when there are no files', () => {
    expect(sourcesBlock(undefined)).toBe('');
    expect(bigBrief('Goal', newBig()).context).not.toContain('Files the owner attached');
  });
});
