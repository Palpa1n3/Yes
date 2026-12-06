/* Work in Alton's PC chat (1.55): reading the rota with pay, and changing it (asks first). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { putRecord } from '@shared/life-edit';
import { AuditLog } from '../../src/main/services/diagnostics';
import { LifeStore } from '../../src/main/services/life-store';
import { ShiftStore } from '../../src/main/services/shift-store';
import { readRota } from '../../src/main/services/rota-reader';
import { addShiftsToRota, shiftsInfo, workRota } from '../../src/main/services/work-tool';

const NOW = new Date('2026-12-08T10:00');
// The stores forget shifts over 70 days old by the real clock: keep it at NOW.
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

function setup(synced = true, approve = true) {
  const life = new LifeStore();
  const shifts = new ShiftStore();
  shifts.follow(life);
  const t = NOW.getTime() - 60_000;
  if (synced)
    life.merge([
      putRecord(
        'shifts',
        { title: 'Tesco', start: '2026-12-09T07:00', end: '2026-12-09T15:00', alarm: true },
        t,
      ),
      putRecord(
        'shifts',
        { title: 'Tesco', start: '2026-12-10T18:00', end: '2026-12-10T22:00' },
        t,
      ),
    ]);
  life.merge([
    putRecord(
      'pay',
      {
        payRate: 12,
        unpaidBreak: 30,
        breakAll: false,
        payNext: '',
        payCycle: 28,
        payLag: 0,
        payWeekOff: true,
        travel: 0,
      },
      t,
    ),
  ]);
  const askApproval = vi.fn(async () => approve);
  return { life, shifts, audit: new AuditLog(), askApproval };
}

describe('work in the PC chat', () => {
  it('reads the rota with paid hours and pay', () => {
    const r = shiftsInfo(setup(), {}, NOW) as {
      shifts: Array<{
        start: string;
        paidHours: number;
        payBeforeTax: string;
        alarmSetOnPhone?: boolean;
      }>;
      totalBeforeTax: string;
      canChange: unknown;
    };
    expect(r.shifts.map((s) => [s.start, s.paidHours, s.payBeforeTax])).toEqual([
      ['2026-12-09T07:00', 7.5, '£90.00'],
      ['2026-12-10T18:00', 4, '£48.00'],
    ]);
    expect(r.shifts[0]?.alarmSetOnPhone).toBe(true);
    expect(r.totalBeforeTax).toBe('£138.00');
    expect(r.canChange).toBe(true);
  });

  it('adds a shift without asking', async () => {
    const c = setup();
    const r = (await workRota(
      c,
      { action: 'add_shift', day: '2026-12-12', from: '22:00', to: '06:00' },
      NOW.getTime(),
    )) as { ok: boolean };
    expect(r.ok).toBe(true);
    expect(c.askApproval).not.toHaveBeenCalled();
    expect(c.shifts.all().find((s) => s.start === '2026-12-12T22:00')).toMatchObject({
      end: '2026-12-13T06:00',
      by: 'pc',
    });
  });

  it('changes a shift after asking, and passes on the alarm already set', async () => {
    const c = setup();
    const r = (await workRota(
      c,
      { action: 'change_shift', start: '2026-12-09', from: '08:00' },
      NOW.getTime(),
    )) as {
      ok: boolean;
      alarm?: string;
    };
    expect(c.askApproval).toHaveBeenCalled();
    expect(r.ok).toBe(true);
    expect(r.alarm).toMatch(/Clock app/);
    expect(c.shifts.all().map((s) => s.start)).toEqual(['2026-12-09T08:00', '2026-12-10T18:00']);
  });

  it('removes nothing when the user says no', async () => {
    const c = setup(true, false);
    const r = (await workRota(
      c,
      { action: 'remove_shift', start: '2026-12-10T18:00' },
      NOW.getTime(),
    )) as { ok: boolean };
    expect(r.ok).toBe(false);
    expect(c.shifts.all()).toHaveLength(2);
  });

  it('removes a shift once approved and adds an at-work note', async () => {
    const c = setup();
    await workRota(c, { action: 'remove_shift', start: '2026-12-10T18:00' }, NOW.getTime());
    expect(c.shifts.all().map((s) => s.start)).toEqual(['2026-12-09T07:00']);
    const n = (await workRota(
      c,
      { action: 'add_note', text: 'Ask about holiday' },
      NOW.getTime(),
    )) as { ok: boolean };
    expect(n.ok).toBe(true);
    expect(c.life.items('workNotes').map((x) => x.text)).toEqual(['Ask about holiday']);
  });

  it('only adds with an older phone app', async () => {
    const c = setup(false);
    const r = (await workRota(
      c,
      { action: 'remove_shift', start: '2026-12-09' },
      NOW.getTime(),
    )) as { ok: boolean; error: string };
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/needs updating/);
    const a = (await workRota(
      c,
      { action: 'add_shift', day: '2026-12-12', from: '09:00', to: '17:00' },
      NOW.getTime(),
    )) as { ok: boolean };
    expect(a.ok).toBe(true);
    expect(c.shifts.all()).toHaveLength(1);
  });

  it('adds shifts read from a rota: keeps what’s there, skips finished ones, notes overlaps', () => {
    const c = setup();
    const r = addShiftsToRota(
      c,
      [
        { title: 'Tesco', start: '2026-12-09T07:00', end: '2026-12-09T15:00' }, // already there
        { title: 'Tesco', start: '2026-12-01T07:00', end: '2026-12-01T15:00' }, // finished
        { title: 'Tesco', start: '2026-12-10T20:00', end: '2026-12-10T23:00' }, // overlaps
        { title: 'Tesco', start: '2026-12-12T09:00', end: '2026-12-12T17:00' },
      ],
      NOW.getTime(),
    );
    expect(r.added.map((s) => s.start)).toEqual(['2026-12-10T20:00', '2026-12-12T09:00']);
    expect([r.already, r.finished, r.clashes.length]).toEqual([1, 1, 1]);
    expect(c.shifts.all()).toHaveLength(4);
  });

  it('reads rota pictures through one forced tool call and checks what comes back', async () => {
    const create = vi.fn(async () => ({
      content: [
        {
          type: 'tool_use',
          input: {
            shifts: [
              { title: 'Late', start: '2026-12-12T22:00', end: '2026-12-12T06:00' },
              { start: 'not a date', end: 'x' },
            ],
            problem: '',
          },
        },
      ],
      usage: { input_tokens: 1, output_tokens: 1 },
    }));
    const r = await readRota(
      { messages: { create } } as never,
      'claude-sonnet-5-5',
      [{ type: 'image/png', base64: 'AA==' }],
      'Tuesday 8 December 2026',
    );
    expect(r.shifts).toEqual([
      { title: 'Late', start: '2026-12-12T22:00', end: '2026-12-13T06:00' },
    ]);
    const args = (create.mock.calls[0] as unknown as [{ tool_choice: unknown }])[0];
    expect(args.tool_choice).toEqual({ type: 'tool', name: 'rota_shifts' });
  });
});
