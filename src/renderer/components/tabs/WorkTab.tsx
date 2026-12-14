import { Bot, CheckCircle2, FolderKanban, Pause, Play, Plus, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Chip } from '@renderer/components/panels/Chip';
import { Panel } from '@renderer/components/panels/Panel';
import { useApprovalStore } from '@renderer/components/hud/ApprovalCards';
import { Button } from '@renderer/components/ui/Button';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { EmptyState } from '@renderer/components/ui/States';
import { Select } from '@renderer/components/ui/controls';
import { useAgentStore } from '@renderer/stores/agentStore';
import { useUiStore } from '@renderer/stores/uiStore';
import type { ActionRecord } from '@shared/audit';
import type { BgTask } from '@shared/bg-tasks';
import type { Project } from '@shared/projects';
import { bigProgress } from '@shared/big-project';
import { SPECIALISTS, type SpecialistId } from '@shared/specialists';
import {
  STATUS_WORDS,
  duration,
  filterTasks,
  projectActions,
  taskActions,
  workSummary,
  type WorkFilter,
  type WorkResult,
  type WorkState,
} from '@shared/work';
import { Columns } from './Columns';

const TONE: Record<BgTask['status'], 'ok' | 'amber' | 'alert' | 'muted' | 'accent'> = {
  queued: 'muted',
  running: 'accent',
  paused: 'amber',
  done: 'ok',
  failed: 'alert',
  cancelled: 'muted',
};

function useWork() {
  const [st, setSt] = useState<WorkState | null>(null);
  const refresh = useCallback(async () => setSt(await window.arc.work.state()), []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [refresh]);
  return { st, refresh };
}

function Message({ r }: { r: WorkResult | null }) {
  if (!r) return null;
  return (
    <p
      role="status"
      className={`mt-2 text-[12px] leading-snug ${r.ok ? 'text-text-muted' : 'text-alert'}`}
    >
      {r.message}
    </p>
  );
}

/** Ask Alton to work on something in the background. */
function NewRequest({ refresh }: { refresh(): Promise<void> }) {
  const [goal, setGoal] = useState('');
  const [sp, setSp] = useState<SpecialistId | 'auto'>('auto');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<WorkResult | null>(null);
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      const res = await window.arc.work.add(goal, sp === 'auto' ? undefined : sp);
      setR(res);
      if (res.ok) setGoal('');
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel code="WRK.01" title="New request" className="shrink-0">
      <label className="micro-label block" htmlFor="work-goal">
        What should it do?
      </label>
      <textarea
        id="work-goal"
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        rows={3}
        placeholder="e.g. Find the cheapest flights to Lisbon in March and compare airlines"
        className="mt-1 w-full resize-y rounded-[6px] border border-line bg-panel-raised px-2 py-1.5 text-[13px] text-text-primary placeholder:text-text-muted/70 focus:border-accent focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Select<SpecialistId | 'auto'>
          label="Who works on it"
          value={sp}
          onChange={setSp}
          options={[
            { value: 'auto', label: 'Choose for me' },
            ...Object.values(SPECIALISTS).map((s) => ({ value: s.id, label: s.label })),
          ]}
        />
        <Button
          variant="primary"
          busy={busy}
          disabled={goal.trim().length < 3}
          icon={<Plus className="h-4 w-4" aria-hidden />}
          onClick={() => void go()}
        >
          Start
        </Button>
      </div>
      <Message r={r} />
      <p className="mt-2 text-[11px] leading-snug text-text-muted">
        Runs in the background (up to 3 at once) and saves its result in Notes. Near your spending
        limit, low-priority work waits.
      </p>
    </Panel>
  );
}

/** Agent Mode (Alton using the mouse and keyboard): what it's doing, pause and stop. */
function AgentPanelBox() {
  const a = useAgentStore();
  const running = a.state !== 'idle' && a.state !== 'done' && a.state !== 'error';
  return (
    <Panel
      code="WRK.02"
      title="Agent Mode"
      chip={<Chip tone={running ? 'accent' : 'muted'}>{running ? a.state : 'Idle'}</Chip>}
      className="shrink-0"
    >
      {running ? (
        <>
          <p className="text-[13px] text-text-primary">{a.task}</p>
          <p className="micro-label mt-1">
            Step {a.step} of {a.maxSteps}
          </p>
          {a.last ? <p className="mt-1 text-[12px] text-text-muted">{a.last}</p> : null}
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => window.arc.agent.pause(a.state !== 'paused')}>
              {a.state === 'paused' ? 'Resume' : 'Pause'}
            </Button>
            <Button size="sm" variant="danger" onClick={() => window.arc.agent.stop()}>
              Stop
            </Button>
          </div>
        </>
      ) : (
        <p className="text-[12px] leading-snug text-text-muted">
          Nothing on screen right now. Ask in chat, e.g. “use my PC to …”. Alton asks before
          anything that pays, sends, deletes or changes settings.
          {a.result ? <span className="mt-1 block">Last time: {a.result}</span> : null}
        </p>
      )}
    </Panel>
  );
}

function TaskRow({ t, selected, onSelect }: { t: BgTask; selected: boolean; onSelect(): void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={`flex w-full items-start gap-3 rounded-[6px] px-3 py-2 text-left ${selected ? 'bg-accent/[0.12]' : 'hover:bg-accent/[0.05]'}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-text-primary">{t.goal}</span>
          <span className="micro-label">
            {SPECIALISTS[t.specialist ?? 'researcher'].label} · {t.steps} step
            {t.steps === 1 ? '' : 's'} · ${t.costUsd.toFixed(2)}
            {t.priority && t.priority !== 'normal' ? ` · ${t.priority} priority` : ''}
            {t.projectId ? ' · project run' : ''}
          </span>
        </span>
        <Chip tone={TONE[t.status]}>{STATUS_WORDS[t.status]}</Chip>
      </button>
    </li>
  );
}

function TaskList({
  st,
  selected,
  onSelect,
}: {
  st: WorkState | null;
  selected: string | null;
  onSelect(id: string): void;
}) {
  const [f, setF] = useState<WorkFilter>('active');
  const sum = st ? workSummary(st) : null;
  const tasks = st ? filterTasks(st.tasks, f) : [];
  const counts: Record<WorkFilter, number> = {
    active: (sum?.running ?? 0) + (sum?.paused ?? 0),
    queued: sum?.queued ?? 0,
    done: st ? filterTasks(st.tasks, 'done').length : 0,
    all: st?.tasks.length ?? 0,
  };
  return (
    <Panel
      code="WRK.03"
      title="Tasks"
      chip={
        <Chip tone={sum?.running ? 'accent' : 'muted'}>
          {sum ? `${sum.running} of ${st?.maxRunning ?? 3} running` : '…'}
        </Chip>
      }
      className="flex-1"
      bodyClassName="flex min-h-0 flex-col"
    >
      <div role="radiogroup" aria-label="Show" className="mb-2 flex border border-line">
        {(['active', 'queued', 'done', 'all'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={f === k}
            onClick={() => setF(k)}
            className={`flex-1 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] ${f === k ? 'bg-accent/15 text-accent' : 'text-text-muted hover:text-accent'}`}
          >
            {k === 'active'
              ? 'Active'
              : k === 'queued'
                ? 'Queued'
                : k === 'done'
                  ? 'Finished'
                  : 'All'}{' '}
            ({counts[k]})
          </button>
        ))}
      </div>
      {st?.now?.length ? (
        <section aria-label="Right now" className="mb-3 shrink-0">
          <h3 className="micro-label">Right now</h3>
          <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
            {st.now.map((l, i) => (
              <li key={i} className="text-[12px] leading-snug">
                <span className={l.kind === 'waiting' ? 'text-amber' : 'text-text-primary'}>
                  {l.kind === 'waiting' ? 'Waiting for you: ' : ''}
                  {l.what}
                </span>{' '}
                <span className="text-text-muted">{l.why}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {st && (st.budgetPct ?? 0) >= 80 ? (
        <p className="mb-2 text-[12px] text-amber">
          {st.budgetPct}% of this month’s spending limit used: low-priority work waits.
        </p>
      ) : null}
      {tasks.length ? (
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {tasks.map((t) => (
            <TaskRow
              key={t.id}
              t={t}
              selected={selected === t.id}
              onSelect={() => onSelect(t.id)}
            />
          ))}
        </ul>
      ) : (
        <EmptyState title={f === 'active' ? 'Nothing running right now' : 'Nothing here'}>
          Ask Alton to work on something on the left, or in chat (“look into … in the background”).
        </EmptyState>
      )}
    </Panel>
  );
}

function TaskDetail({ t, refresh }: { t: BgTask | null; refresh(): Promise<void> }) {
  const [r, setR] = useState<WorkResult | null>(null);
  const [goal, setGoal] = useState(t?.goal ?? '');
  useEffect(() => {
    setR(null);
    setGoal(t?.goal ?? '');
  }, [t?.id, t?.goal]);
  if (!t)
    return (
      <Panel code="WRK.04" title="Details" className="shrink-0">
        <p className="text-[12px] text-text-muted">Pick a task to see its details and result.</p>
      </Panel>
    );
  const act = async (
    action: Parameters<typeof window.arc.work.task>[1],
    value?: string,
  ): Promise<void> => {
    if (
      action === 'cancel' &&
      !(await askConfirm({
        title: 'Cancel this task?',
        body: `“${t.goal}” stops, and anything it found so far isn’t saved.`,
        confirm: 'Cancel task',
        cancel: 'Keep it',
        danger: true,
      }))
    )
      return;
    setR(await window.arc.work.task(t.id, action, value));
    await refresh();
  };
  const actions = taskActions(t);
  const now = Date.now();
  return (
    <Panel
      code="WRK.04"
      title="Details"
      chip={<Chip tone={TONE[t.status]}>{STATUS_WORDS[t.status]}</Chip>}
      className="shrink-0"
    >
      {t.status === 'queued' ? (
        <label className="block text-[12px] text-text-muted">
          What it will do
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={2}
            className="mt-1 w-full rounded-[6px] border border-line bg-panel-raised px-2 py-1 text-[13px] text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
      ) : (
        <p className="text-[13px] text-text-primary">{t.goal}</p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
        {t.after ? (
          <>
            <dt className="text-text-muted">Waits for</dt>
            <dd>{t.afterGoal}</dd>
          </>
        ) : null}
        {t.status === 'queued' && t.retries ? (
          <>
            <dt className="text-text-muted">Trying again</dt>
            <dd>shortly, after a temporary failure</dd>
          </>
        ) : null}
        <dt className="text-text-muted">Done by</dt>
        <dd>{SPECIALISTS[t.specialist ?? 'researcher'].label}</dd>
        <dt className="text-text-muted">Asked</dt>
        <dd>{duration(now - t.createdAt)} ago</dd>
        {t.startedAt ? (
          <>
            <dt className="text-text-muted">{t.finishedAt ? 'Took' : 'Running for'}</dt>
            <dd>{duration((t.finishedAt ?? now) - t.startedAt)}</dd>
          </>
        ) : null}
        <dt className="text-text-muted">Steps · cost</dt>
        <dd>
          {t.steps} · ${t.costUsd.toFixed(2)}
        </dd>
        {t.check ? (
          <>
            <dt className="text-text-muted">Checked</dt>
            <dd>
              {t.check.confidence} confidence{t.check.reviewed ? ' (second look)' : ' (rules)'}
            </dd>
          </>
        ) : null}
      </dl>
      {t.check?.issues.length ? (
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[12px] text-amber">
          {t.check.issues.slice(0, 4).map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : null}
      {t.error ? <p className="mt-2 text-[12px] text-alert">{t.error}</p> : null}
      {t.result ? (
        <div className="mt-3">
          <p className="micro-label">Result (start)</p>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-line text-[12px] leading-snug text-text-primary">
            {t.result.replace(/\*\*|__|^#+\s*/gm, '')}
          </p>
          <Button size="sm" className="mt-2" onClick={() => useUiStore.getState().setTab('notes')}>
            Open in Notes
          </Button>
        </div>
      ) : null}
      {actions.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {actions.includes('pause') && (
            <Button
              size="sm"
              icon={<Pause className="h-3.5 w-3.5" aria-hidden />}
              aria-label="Pause task"
              onClick={() => void act('pause')}
            >
              Pause
            </Button>
          )}
          {actions.includes('retry') && (
            <Button
              size="sm"
              icon={<Play className="h-3.5 w-3.5" aria-hidden />}
              title="Starts it again. It costs about what it did the first time."
              onClick={() => void act('retry')}
            >
              Try again
            </Button>
          )}
          {actions.includes('resume') && (
            <Button
              size="sm"
              icon={<Play className="h-3.5 w-3.5" aria-hidden />}
              aria-label="Resume task"
              onClick={() => void act('resume')}
            >
              Resume
            </Button>
          )}
          {actions.includes('edit') && goal.trim() !== t.goal && (
            <Button size="sm" variant="primary" onClick={() => void act('edit', goal)}>
              Save change
            </Button>
          )}
          {actions.includes('prioritise') && (
            <Select<'high' | 'normal' | 'low'>
              label="Priority"
              value={t.priority ?? 'normal'}
              onChange={(v) => void act('prioritise', v)}
              options={[
                { value: 'high', label: 'High priority' },
                { value: 'normal', label: 'Normal priority' },
                { value: 'low', label: 'Low priority' },
              ]}
            />
          )}
          {actions.includes('cancel') && (
            <Button
              size="sm"
              variant="danger"
              icon={<X className="h-3.5 w-3.5" aria-hidden />}
              aria-label="Cancel task"
              onClick={() => void act('cancel')}
            >
              Cancel
            </Button>
          )}
        </div>
      ) : null}
      <Message r={r} />
    </Panel>
  );
}

function Projects({ list, refresh }: { list: Project[]; refresh(): Promise<void> }) {
  const [goal, setGoal] = useState('');
  const [every, setEvery] = useState('24');
  const [days, setDays] = useState('7');
  const [files, setFiles] = useState<Awaited<ReturnType<typeof window.arc.work.pickFiles>>>(null);
  const [build, setBuild] = useState(false);
  const [r, setR] = useState<WorkResult | null>(null);
  const open = list.filter((p) => p.status === 'active' || p.status === 'paused');
  const finished = list.filter((p) => p.status === 'done' && p.big?.folder).slice(0, 3);
  const openFolder = (p: Project): void =>
    void window.arc.work.openFolder(p.id).then((res) => setR(res.ok ? null : res));
  const act = async (p: Project, a: 'pause' | 'resume' | 'cancel'): Promise<void> => {
    if (
      a === 'cancel' &&
      !(await askConfirm({
        title: 'Cancel this project?',
        body: `“${p.goal}” stops. Runs already done stay in Notes.`,
        confirm: 'Cancel project',
        cancel: 'Keep it',
        danger: true,
      }))
    )
      return;
    setR(await window.arc.work.project(p.id, a));
    await refresh();
  };
  return (
    <Panel
      code="WRK.05"
      title="Projects"
      chip={<Chip tone={open.length ? 'accent' : 'muted'}>{open.length} running</Chip>}
      className="shrink-0"
    >
      {open.length ? (
        <ul className="space-y-2">
          {open.map((p) => (
            <li key={p.id} className="text-[12px]">
              <div className="flex items-start justify-between gap-2">
                <span className="text-text-primary">{p.goal}</span>
                <Chip tone={p.status === 'active' ? 'accent' : 'amber'}>{p.status}</Chip>
              </div>
              <p className="micro-label mt-0.5">
                {p.big ? (
                  bigProgress(p.big)
                ) : (
                  <>
                    {p.runs.length} run{p.runs.length === 1 ? '' : 's'} · every {p.everyHours} h ·
                    {p.status === 'active'
                      ? ` next in ${duration(Math.max(0, p.nextAt - Date.now()))} ·`
                      : ''}{' '}
                    until {new Date(p.until).toLocaleDateString()}
                  </>
                )}
              </p>
              <div className="mt-1 flex gap-2">
                {p.big?.folder && (
                  <Button
                    size="sm"
                    aria-label={`Open the folder for: ${p.goal}`}
                    onClick={() => openFolder(p)}
                  >
                    Open folder
                  </Button>
                )}
                {projectActions(p).map((a) => (
                  <Button
                    key={a}
                    size="sm"
                    variant={a === 'cancel' ? 'danger' : 'secondary'}
                    aria-label={`${a === 'pause' ? 'Pause' : a === 'resume' ? 'Resume' : 'Cancel'} project: ${p.goal}`}
                    onClick={() => void act(p, a)}
                  >
                    {a === 'pause' ? 'Pause' : a === 'resume' ? 'Resume' : 'Cancel'}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-text-muted">
          A project repeats a task over days, e.g. “check PS5 prices every day for a week”.
        </p>
      )}
      {finished.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-line/50 pt-3" aria-label="Finished projects">
          {finished.map((p) => (
            <li key={p.id} className="text-[12px]">
              <div className="flex items-start justify-between gap-2">
                <span className="text-text-primary">{p.goal}</span>
                <Chip tone={p.big?.checks?.length ? 'amber' : 'ok'}>done</Chip>
              </div>
              {p.big?.checks?.length ? (
                <p className="mt-0.5 text-amber">Worth a look: {p.big.checks.join(' ')}</p>
              ) : null}
              <Button
                size="sm"
                className="mt-1"
                aria-label={`Open the folder for: ${p.goal}`}
                onClick={() => openFolder(p)}
              >
                Open folder
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-3 space-y-2 border-t border-line/50 pt-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await window.arc.work.startProject(
            goal,
            Number(every),
            Number(days),
            build,
            build ? files?.id : undefined,
          );
          setR(res);
          if (res.ok) {
            setGoal('');
            if (build) setFiles(null);
          }
          await refresh();
        }}
      >
        <label className="block text-[12px] text-text-muted">
          New project
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="What to keep doing"
            className="mt-1 h-8 w-full rounded-[6px] border border-line bg-panel-raised px-2 text-[13px] text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
        <label className="flex items-center gap-2 text-[12px] text-text-muted">
          <input type="checkbox" checked={build} onChange={(e) => setBuild(e.target.checked)} />
          One finished piece, done in reviewed steps (stops at $0.50)
        </label>
        {build && (
          <div className="text-[12px] text-text-muted">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                type="button"
                onClick={() => void window.arc.work.pickFiles().then((f) => f && setFiles(f))}
              >
                Add your own notes
              </Button>
              {files && (
                <Button size="sm" type="button" onClick={() => setFiles(null)}>
                  Remove them
                </Button>
              )}
            </div>
            {files && (
              <>
                <ul className="mt-1" aria-label="Files for this project">
                  {files.files.map((f) => (
                    <li key={f.name} className="text-text-primary">
                      {f.name}
                      {f.cut ? ' (only the first part fits)' : ''}
                    </li>
                  ))}
                </ul>
                {files.left.length > 0 && <p>Not used: {files.left.join(', ')}.</p>}
                <p>Their text is sent to Claude as part of the project.</p>
              </>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
          <label className={build ? 'hidden' : undefined}>
            Every{' '}
            <input
              value={every}
              inputMode="numeric"
              onChange={(e) => setEvery(e.target.value.replace(/\D/g, ''))}
              className="h-7 w-12 rounded-[4px] border border-line bg-panel-raised px-1 text-right text-text-primary"
              aria-label="Every how many hours"
            />{' '}
            h
          </label>
          <label className={build ? 'hidden' : undefined}>
            for{' '}
            <input
              value={days}
              inputMode="numeric"
              onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))}
              className="h-7 w-12 rounded-[4px] border border-line bg-panel-raised px-1 text-right text-text-primary"
              aria-label="For how many days"
            />{' '}
            days
          </label>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={goal.trim().length < 3}
            icon={<FolderKanban className="h-3.5 w-3.5" aria-hidden />}
          >
            Start project
          </Button>
        </div>
      </form>
      <Message r={r} />
    </Panel>
  );
}

/** Approvals waiting now (they also appear as cards), and the recent history of answers. */
function Approvals() {
  const waiting = useApprovalStore((s) => s.items.length);
  const [hist, setHist] = useState<ActionRecord[]>([]);
  useEffect(() => {
    const load = (): void =>
      void window.arc.app.history().then((h) =>
        setHist(
          h
            .filter((x) => /^(Approved|Denied):/.test(x.text))
            .slice(-8)
            .reverse(),
        ),
      );
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <Panel
      code="WRK.06"
      title="Approvals"
      chip={
        <Chip tone={waiting ? 'amber' : 'muted'}>
          {waiting ? `${waiting} waiting` : 'None waiting'}
        </Chip>
      }
      className="shrink-0"
    >
      {waiting ? (
        <p className="mb-2 text-[12px] text-amber">
          <ShieldCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          Waiting for you: answer on the card at the bottom of the window.
        </p>
      ) : null}
      {hist.length ? (
        <ul className="space-y-1 text-[12px]">
          {hist.map((h) => (
            <li key={`${h.at}-${h.text}`} className="flex gap-2">
              <CheckCircle2
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${h.ok ? 'text-ok' : 'text-alert'}`}
                aria-hidden
              />
              <span className="min-w-0 flex-1 text-text-primary">{h.text}</span>
              <span className="shrink-0 text-text-muted">
                {new Date(h.at).toLocaleDateString()}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-text-muted">
          No approvals yet. Alton asks before anything risky.
        </p>
      )}
    </Panel>
  );
}

/** Alton's work (EXPANSION-PLAN.md, Stage D1): background tasks and projects (the same ones the
 *  chat tools manage), Agent Mode, and approvals, in one place. */
export function WorkTab() {
  const { st, refresh } = useWork();
  const [selected, setSelected] = useState<string | null>(null);
  const task = st?.tasks.find((t) => t.id === selected) ?? null;
  return (
    <Columns
      left={
        <>
          <NewRequest refresh={refresh} />
          <AgentPanelBox />
        </>
      }
      center={<TaskList st={st} selected={selected} onSelect={setSelected} />}
      right={
        <>
          <TaskDetail t={task} refresh={refresh} />
          <Projects list={st?.projects ?? []} refresh={refresh} />
          <Approvals />
          <p className="flex items-center gap-1.5 px-1 text-[11px] text-text-muted">
            <Bot className="h-3.5 w-3.5" aria-hidden /> Same work as in chat: ask “what are you
            working on?”
          </p>
        </>
      }
    />
  );
}
