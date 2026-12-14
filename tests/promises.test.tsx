// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LifeTab } from '@renderer/components/tabs/LifeTab';
import { promiseNotes, runCommitments, type Commitment } from '@shared/commitments';
import { editRecords } from '@shared/life-edit';
import { applyRecords, detectChanges, mergeRecords, type LifeData } from '@shared/life-sync';
import { phoneRisk } from '@shared/phone-guard';
import { runPhoneTool } from '../phone/src/tools';
import { installArcMock } from './arcMock';

const NOTHING: LifeData = {
  people: [],
  payslips: [],
  priceWatches: [],
  reminders: [],
  pay: [],
  sleep: [],
  payday: [],
  shifts: [],
  workNotes: [],
  work: [],
  commitments: [], practice: [],
};
const promise: Commitment = { id: 'c-1', what: 'Send the invoice', who: 'Sam', createdAt: 1 };

describe('promises on both devices', () => {
  it('a promise made on the phone reaches the PC, and a tick on the PC reaches the phone', () => {
    const phone = { ...NOTHING, commitments: [promise] };
    const sent = detectChanges(phone, {}, 100);
    const pc = mergeRecords({}, sent.records).store;
    expect(Object.keys(pc)).toEqual(['commitments:c-1']);

    const tick = editRecords('commitments', { ...promise, doneAt: 150 }, 'c-1', 200);
    if ('error' in tick) throw new Error(tick.error);
    const back = applyRecords(phone, sent.meta, tick.records);
    expect(back.data.commitments).toEqual([{ ...promise, doneAt: 150 }]);
  });

  it('the phone tool adds and ticks, and asks first after reading outside content', () => {
    const state = { people: [], memories: [], lists: [], country: '44', android: true };
    const added = runPhoneTool(
      'commitments',
      { action: 'add', what: 'Ring the bank', due: '2026-12-20' },
      state,
    ).commitments as Commitment[];
    expect(added[0]?.what).toBe('Ring the bank');
    const done = runPhoneTool(
      'commitments',
      { action: 'done', which: 'bank' },
      { ...state, commitments: added },
    ).commitments as Commitment[];
    expect(done[0]?.doneAt).toBeGreaterThan(0);
    expect(
      runPhoneTool('commitments', { action: 'list' }, { ...state, commitments: done }).commitments,
    ).toBeUndefined();
    expect(phoneRisk('commitments', { action: 'list' }, false)).toBeNull();
    for (const action of ['add', 'done', 'drop'])
      expect(phoneRisk('commitments', { action }, false)).toBe('change your promises');
  });

  it('plans phone notifications the evening before, on the day, then daily when late', () => {
    const due = new Date(2026, 11, 20, 23, 59).getTime();
    const one = [{ ...promise, due }];
    const at = (d: number, h: number): number => new Date(2026, 11, d, h).getTime();
    const plan = (now: number) => promiseNotes(one, now).map((n) => [n.title.split(':')[0], n.at]);
    expect(plan(at(15, 12))).toEqual([
      ['Due tomorrow', at(19, 18)],
      ['Due today', at(20, 9)],
    ]);
    expect(plan(at(20, 12))).toEqual([['Overdue', at(21, 9)]]);
    expect(plan(at(23, 8))).toEqual([['Overdue', at(23, 9)]]);
    expect(promiseNotes([{ ...promise }], at(15, 12))).toEqual([]);
    expect(promiseNotes([{ ...promise, due, doneAt: 5 }], at(15, 12))).toEqual([]);
  });

  it('refuses a promise with no words', () => {
    expect(editRecords('commitments', { what: '  ' }, undefined, 1)).toHaveProperty('error');
    expect(runCommitments([], { action: 'add', what: ' ' }, 1).all).toEqual([]);
  });
});

describe('the Promises area on the PC', () => {
  let arc: ReturnType<typeof installArcMock>;
  beforeEach(() => {
    arc = installArcMock();
    arc.life.state = vi.fn(async () => ({
      ...NOTHING,
      commitments: [promise],
      shiftSync: false,
    }));
  });
  afterEach(cleanup);

  it('lists, ticks off and adds', async () => {
    render(<LifeTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Promises' }));
    await screen.findByText('Send the invoice');
    fireEvent.click(screen.getByRole('button', { name: /^Done/ }));
    await waitFor(() =>
      expect(arc.life.save).toHaveBeenCalledWith(
        'commitments',
        expect.objectContaining({ id: 'c-1', doneAt: expect.any(Number) }),
        'c-1',
      ),
    );
    fireEvent.change(screen.getByLabelText('Promise'), { target: { value: 'Book the car in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(arc.life.save).toHaveBeenCalledWith('commitments', {
        what: 'Book the car in',
        who: '',
      }),
    );
  });
});
