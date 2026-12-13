import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RoutineService } from '../../src/main/services/routine-service';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function service(file: string): RoutineService {
  const s = new RoutineService({
    file,
    execute: () =>
      Promise.resolve({ commandId: 'x', status: 'success', message: '', timestamp: 0 }),
    briefing: () => '',
    onChange: () => {},
    onProgress: () => {},
  });
  s.load();
  return s;
}
const say = (text: string) => ({ kind: 'say', target: text });
const make = (name: string, text: string, id?: string) =>
  ({ id, name, icon: 'Zap', phrases: [], steps: [say(text)], runAtStartup: false }) as never;

describe('earlier versions of routines', () => {
  it('keeps what a change replaced and can put it back, both ways, after a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rtn-'));
    dirs.push(dir);
    const file = join(dir, 'routines.json');
    const s = service(file);
    const id = s.upsert(make('Focus', 'one')).at(-1)!.id;
    s.upsert(make('Focus', 'two', id));
    s.upsert(make('Focus', 'two', id)); // no change, nothing extra kept
    expect(s.history().filter((v) => v.routine.id === id)).toHaveLength(1);

    const again = service(file);
    const old = again.history()[0]!;
    expect(old.why).toBe('changed');
    const back = again.restore(old.key).find((r) => r.id === id);
    expect(back?.steps[0]?.target).toBe('one');
    expect(again.history()[0]?.routine.steps[0]?.target).toBe('two');
  });

  it('brings back a deleted routine and keeps only five versions of one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rtn-'));
    dirs.push(dir);
    const s = service(join(dir, 'routines.json'));
    const id = s.upsert(make('Night', 'v0')).at(-1)!.id;
    for (let i = 1; i <= 8; i++) s.upsert(make('Night', `v${i}`, id));
    expect(s.history().filter((v) => v.routine.id === id)).toHaveLength(5);
    s.remove(id);
    const gone = s.history()[0]!;
    expect(gone.why).toBe('deleted');
    expect(s.restore(gone.key).some((r) => r.id === id)).toBe(true);
    expect(() => s.restore(99999)).toThrow();
  });
});
