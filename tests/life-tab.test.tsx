import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcAPI } from '@shared/ipc';
import { LifeTab } from '@renderer/components/tabs/LifeTab';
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
});
