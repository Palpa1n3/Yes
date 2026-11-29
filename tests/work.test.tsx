import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArcAPI } from '@shared/ipc';
import type { BgTask } from '@shared/bg-tasks';
import type { Project } from '@shared/projects';
import {
  duration,
  filterTasks,
  projectActions,
  taskActions,
  workResult,
  workSummary,
} from '@shared/work';
import { WorkTab } from '@renderer/components/tabs/WorkTab';
import { ConfirmHost } from '@renderer/components/ui/ConfirmDialog';
import { installArcMock } from './arcMock';

const T = (o: Partial<BgTask> & { id: string; status: BgTask['status'] }): BgTask => ({
  kind: 'research',
  goal: `Goal ${o.id}`,
  createdAt: 1000,
  updatedAt: 1000,
  steps: 2,
  costUsd: 0.04,
  ...o,
});
const tasks = [
  T({
    id: 'a',
    status: 'running',
    updatedAt: 5000,
    startedAt: 2000,
    goal: 'Compare Lisbon flights',
  }),
  T({ id: 'b', status: 'paused', updatedAt: 4000 }),
  T({ id: 'c', status: 'queued', updatedAt: 3000 }),
  T({
    id: 'd',
    status: 'done',
    updatedAt: 6000,
    goal: 'Cheapest Switch OLED',
    result: 'Amazon Renewed at £190…',
    check: { confidence: 'high', issues: [], reviewed: true },
  }),
  T({ id: 'e', status: 'failed', updatedAt: 2000, error: 'No search results.' }),
];
const project: Project = {
  id: 'p1',
  goal: 'Watch PS5 prices',
  everyHours: 24,
  until: Date.now() + 5 * 86_400_000,
  createdAt: 0,
  nextAt: Date.now() + 3 * 3_600_000,
  status: 'active',
  runs: [{ at: 1, taskId: 'x', summary: '£399' }],
};

describe('work model', () => {
  it('filters and counts', () => {
    expect(filterTasks(tasks, 'active').map((t) => t.id)).toEqual(['a', 'b']);
    expect(filterTasks(tasks, 'queued').map((t) => t.id)).toEqual(['c']);
    expect(filterTasks(tasks, 'done').map((t) => t.id)).toEqual(['d', 'e']);
    expect(filterTasks(tasks, 'all')).toHaveLength(5);
    expect(workSummary({ tasks, projects: [project] })).toEqual({
      running: 1,
      paused: 1,
      queued: 1,
      done: 1,
      failed: 1,
      activeProjects: 1,
    });
  });

  it('offers only the actions that make sense', () => {
    expect(taskActions(tasks[0]!)).toEqual(['pause', 'cancel', 'prioritise']);
    expect(taskActions(tasks[1]!)).toEqual(['resume', 'cancel', 'prioritise']);
    expect(taskActions(tasks[2]!)).toEqual(['edit', 'prioritise', 'cancel']);
    expect(taskActions(tasks[3]!)).toEqual([]);
    expect(projectActions(project)).toEqual(['pause', 'cancel']);
    expect(projectActions({ ...project, status: 'done' })).toEqual([]);
  });

  it('durations and results read naturally', () => {
    expect(duration(3 * 60_000)).toBe('3 min');
    expect(duration(125 * 60_000)).toBe('2 h 5 min');
    expect(duration(27 * 3_600_000)).toBe('1 day 3 h');
    expect(workResult({ error: 'No such task' })).toEqual({ ok: false, message: 'No such task' });
    expect(workResult({ result: 'Paused.' })).toEqual({ ok: true, message: 'Paused.' });
  });
});

describe('Alton’s work screen', () => {
  let arc: ArcAPI;
  beforeEach(() => {
    arc = installArcMock();
    vi.mocked(arc.work.state).mockResolvedValue({
      tasks,
      projects: [project],
      maxRunning: 3,
      budgetPct: 0,
    });
    vi.mocked(arc.app.history).mockResolvedValue([
      { at: 1, source: 'action', text: 'Approved: Close Spotify', ok: true },
      { at: 2, source: 'action', text: 'Opened Steam', ok: true },
    ]);
  });

  it('lists active work, shows details, and pauses through the shared service', async () => {
    render(<WorkTab />);
    await screen.findByText('Compare Lisbon flights');
    expect(screen.getByText('1 of 3 running')).toBeTruthy();
    expect(screen.queryByText('Cheapest Switch OLED')).toBeNull(); // finished: not under Active
    fireEvent.click(screen.getByText('Compare Lisbon flights'));
    fireEvent.click(screen.getByRole('button', { name: 'Pause task' }));
    expect(screen.getByRole('button', { name: 'Pause project: Watch PS5 prices' })).toBeTruthy();
    await waitFor(() => expect(arc.work.task).toHaveBeenCalledWith('a', 'pause', undefined));
    // Projects and approval history.
    expect(screen.getByText('Watch PS5 prices')).toBeTruthy();
    await screen.findByText('Approved: Close Spotify');
    expect(screen.queryByText('Opened Steam')).toBeNull();
  });

  it('finished work shows its checked result', async () => {
    render(<WorkTab />);
    await screen.findByText('Compare Lisbon flights');
    fireEvent.click(screen.getByRole('radio', { name: /Finished/ }));
    fireEvent.click(screen.getByText('Cheapest Switch OLED'));
    expect(screen.getByText(/Amazon Renewed at £190/)).toBeTruthy();
    expect(screen.getByText(/high confidence \(second look\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open in Notes' })).toBeTruthy();
  });

  it('cancelling asks first, and Keep it changes nothing', async () => {
    render(
      <>
        <WorkTab />
        <ConfirmHost />
      </>,
    );
    await screen.findByText('Compare Lisbon flights');
    fireEvent.click(screen.getByText('Compare Lisbon flights'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel task' }));
    await screen.findByRole('alertdialog', { name: 'Cancel this task?' });
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    await act(async () => {});
    expect(arc.work.task).not.toHaveBeenCalled();
  });

  it('a new request goes to the shared background service', async () => {
    render(<WorkTab />);
    await screen.findByText('Compare Lisbon flights');
    fireEvent.change(screen.getByLabelText('What should it do?'), {
      target: { value: 'Find a good used road bike under £400' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() =>
      expect(arc.work.add).toHaveBeenCalledWith('Find a good used road bike under £400', undefined),
    );
  });
});
