import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcAPI } from '@shared/ipc';
import { LifeTab } from '@renderer/components/tabs/LifeTab';
import { ConfirmHost } from '@renderer/components/ui/ConfirmDialog';
import { installArcMock } from './arcMock';

let arc: ArcAPI;
beforeEach(() => {
  arc = installArcMock();
  vi.mocked(arc.life.state).mockResolvedValue({
    people: [{ name: 'Mum', phone: '07700 900123' }],
    payslips: [],
    priceWatches: [],
    reminders: [],
    pay: [
      {
        payRate: 12.21,
        unpaidBreak: 30,
        breakAll: false,
        payNext: '2026-12-11',
        payCycle: 28,
        payLag: 0,
        payWeekOff: true,
        travel: 25,
      },
    ],
    sleep: [],
    payday: [
      {
        day: '2026-12-11',
        periodStart: '2026-11-09',
        periodEnd: '2026-12-07',
        hours: 98.5,
        gross: 1231.25,
        net: 1104.2,
        shifts: 13,
        at: 1,
      },
    ],
    shifts: [],
    commitments: [], practice: [], workNotes: [],
    work: [],
    shiftSync: false,
  });
});

describe('Life screen', () => {
  it('shows the payday glance and how pay works (payday week not included)', async () => {
    render(<LifeTab />);
    expect(await screen.findByText('£1,104.20')).toBeTruthy();
    expect(screen.getByText(/payday week isn’t included/)).toBeTruthy();
  });

  it('adds a shift and a person through the PC channels', async () => {
    render(<LifeTab />);
    await screen.findByText('£1,104.20');
    fireEvent.click(screen.getByRole('button', { name: /Add shift/ }));
    await waitFor(() => expect(arc.life.addShift).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'People' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Sam' } });
    fireEvent.click(screen.getByRole('button', { name: /Add$/ }));
    await waitFor(() =>
      expect(arc.life.save).toHaveBeenCalledWith(
        'people',
        expect.objectContaining({ name: 'Sam' }),
        undefined,
      ),
    );
  });

  it('editing someone passes their old key so a rename replaces them', async () => {
    render(<LifeTab />);
    await screen.findByText('£1,104.20');
    fireEvent.click(screen.getByRole('button', { name: 'People' }));
    fireEvent.click(await screen.findByText('Mum'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mother' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(arc.life.save).toHaveBeenCalledWith(
        'people',
        expect.objectContaining({ name: 'Mother' }),
        'mum',
      ),
    );
  });

  describe('work (1.55)', () => {
    const soon = (() => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();
    const shift = { title: 'Tesco', start: `${soon}T07:00`, end: `${soon}T15:00`, alarm: true };
    const synced = async (): Promise<void> => {
      const base = await arc.life.state();
      vi.mocked(arc.life.state).mockResolvedValue({
        ...base,
        shifts: [shift],
        commitments: [], practice: [], workNotes: [{ text: 'Ask about holiday', at: 5 }],
        work: [{ workName: 'Tesco', workSet: true, shiftLead: 90, workLists: ['Shopping'] }],
        shiftSync: true,
      });
    };

    it('without a new phone app shifts can’t be changed and says why', async () => {
      vi.mocked(arc.life.state).mockResolvedValue({
        ...(await arc.life.state()),
        shifts: [shift],
      });
      render(<LifeTab />);
      await screen.findAllByText(/07:00–15:00/);
      expect(screen.queryByRole('button', { name: /^Change .*07:00/ })).toBeNull();
      expect(screen.getAllByText(/Update Alton on your phone/).length).toBeGreaterThan(0);
    });

    it('changes a shift with its old key and warns about the alarm already set', async () => {
      await synced();
      const done = vi.mocked(arc.life.save).mockResolvedValue({ ok: true, message: 'Saved.' });
      render(<LifeTab />);
      fireEvent.click(await screen.findByRole('button', { name: /^Change .*07:00/ }));
      const form = screen.getByRole('form', { name: 'Change shift' });
      fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '08:00' } });
      fireEvent.click(within(form).getByRole('button', { name: 'Save shift' }));
      await waitFor(() =>
        expect(done).toHaveBeenCalledWith(
          'shifts',
          expect.objectContaining({ start: `${soon}T08:00`, title: 'Tesco' }),
          `${soon}T07:00/${soon}T15:00`,
        ),
      );
      expect(await screen.findByText(/turn the old one off in the Clock app/)).toBeTruthy();
    });

    it('removes a shift after asking', async () => {
      await synced();
      render(
        <>
          <LifeTab />
          <ConfirmHost />
        </>,
      );
      fireEvent.click(await screen.findByRole('button', { name: /^Remove .*07:00/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
      await waitFor(() =>
        expect(arc.life.remove).toHaveBeenCalledWith('shifts', `${soon}T07:00/${soon}T15:00`),
      );
    });

    it('shows the month rota, at-work notes and settings, and adds a note', async () => {
      await synced();
      render(<LifeTab />);
      expect(await screen.findByText('Ask about holiday')).toBeTruthy();
      expect(screen.getByText(/Wake-up alarm 90 minutes/)).toBeTruthy();
      if (
        soon.slice(0, 7) !==
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
      )
        fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
      expect(screen.getByRole('button', { name: /1 shift$/ })).toBeTruthy();
      fireEvent.change(screen.getByLabelText('At-work note'), {
        target: { value: 'Return the keys' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
      await waitFor(() =>
        expect(arc.life.save).toHaveBeenCalledWith(
          'workNotes',
          expect.objectContaining({ text: 'Return the keys' }),
        ),
      );
    });
  });

  it('reads a rota from pictures, lets you drop one, then adds the rest', async () => {
    const a = { title: 'Work', start: '2026-12-20T07:00', end: '2026-12-20T15:00' };
    const b = { title: 'Work', start: '2026-12-21T22:00', end: '2026-12-22T06:00' };
    vi.mocked(arc.life.readRota).mockResolvedValue({
      ok: true,
      message: 'Read 2 shifts.',
      shifts: [a, b],
    });
    render(<LifeTab />);
    await screen.findByText('£1,104.20');
    fireEvent.click(screen.getByRole('button', { name: /Read rota from screenshots/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Remove Sun 20 Dec/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 shift' }));
    await waitFor(() => expect(arc.life.addShifts).toHaveBeenCalledWith([b]));
  });
});
