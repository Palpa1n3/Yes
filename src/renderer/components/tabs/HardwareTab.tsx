import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { Feather, Gauge, Rocket, RotateCcw, Scale } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Chip } from '@renderer/components/panels/Chip';
import { Panel } from '@renderer/components/panels/Panel';
import { Button } from '@renderer/components/ui/Button';
import { an } from '@renderer/lib/name';
import { MODES, type HardwareStatus, type PerfMode } from '@shared/hardware';
import { PC_MODES, type PcMode, type PcModeState } from '@shared/pc-modes';
import type { LightsResult } from '@shared/lights';
import { Columns } from './Columns';

const MODE_ICON = { silent: Feather, balanced: Scale, turbo: Rocket } as const;

function useHardware() {
  const [st, setSt] = useState<HardwareStatus | null>(null);
  const refresh = useCallback(async () => setSt(await window.arc.hardware.status()), []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [refresh]);
  return { st, refresh };
}

function Result({ r }: { r: LightsResult | null }) {
  if (!r) return null;
  return (
    <p
      role="status"
      className={`mt-3 rounded-[2px] border px-3 py-2 text-[12px] leading-snug ${r.ok ? 'border-ok/40 text-text-primary' : 'border-alert/50 text-alert'}`}
    >
      {r.message}
    </p>
  );
}

function Figure({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div>
      <div className="micro-label">{label}</div>
      <div className="numeric text-[22px] font-extralight leading-tight text-ice">
        {value === null ? '—' : Math.round(value)}
        <span className="ml-1 text-[12px] text-text-muted">{unit}</span>
      </div>
    </div>
  );
}

/** Gaming, Work, Quiet, Performance: each says what it will change first, and can be left. */
function PcModesPanel({ refresh }: { refresh(): Promise<void> }) {
  const [state, setState] = useState<PcModeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LightsResult | null>(null);
  useEffect(() => {
    void window.arc.hardware.pcMode('state').then((r) => setState(r.state));
  }, []);
  const run = async (action: 'enter' | 'exit', mode?: PcMode): Promise<void> => {
    if (
      mode &&
      !(await askConfirm({
        title: `${PC_MODES[mode].label} mode`,
        body: PC_MODES[mode].changes.join('\n'),
        confirm: `Start ${PC_MODES[mode].label} mode`,
      }))
    )
      return;
    setBusy(true);
    try {
      const r = await window.arc.hardware.pcMode(action, mode);
      setState(r.state);
      setResult(r.result ?? null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel code="ENG.00" title="PC modes" className="shrink-0">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(PC_MODES) as PcMode[]).map((m) => (
          <Button
            key={m}
            variant={state?.mode === m ? 'primary' : undefined}
            aria-pressed={state?.mode === m}
            disabled={busy}
            onClick={() => void run('enter', m)}
          >
            {PC_MODES[m].label}
          </Button>
        ))}
        {state?.mode ? (
          <Button disabled={busy} onClick={() => void run('exit')}>
            Leave {state.label} mode
          </Button>
        ) : null}
      </div>
      {result ? (
        <p
          role="status"
          className={`mt-2 text-[12px] ${result.ok ? 'text-text-muted' : 'text-alert'}`}
        >
          {result.message}
        </p>
      ) : null}
    </Panel>
  );
}

function ModePanel({ st, refresh }: { st: HardwareStatus | null; refresh(): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LightsResult | null>(null);
  const plan = st?.plans.find((p) => p.active);
  const pick = async (m: PerfMode): Promise<void> => {
    const gpuChange =
      !!st?.gpu?.defaultLimitW &&
      (m === 'silent' || (st.gpu.limitW ?? 0) < st.gpu.defaultLimitW - 1);
    if (
      gpuChange &&
      !(await askConfirm({
        title: `${MODES[m].label} mode`,
        body: `${MODES[m].about}\n\nThis changes the graphics card’s power limit, so Windows will ask you to confirm.`,
        confirm: `Switch to ${MODES[m].label}`,
      }))
    )
      return;
    setBusy(true);
    try {
      setResult(await window.arc.hardware.mode(m));
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      code="ENG.01"
      title="Mode"
      chip={<Chip tone="muted">{st?.mode ? MODES[st.mode].label : 'Custom'}</Chip>}
      className="shrink-0"
    >
      <div className="grid grid-cols-3 gap-2">
        {(['silent', 'balanced', 'turbo'] as const).map((m) => {
          const Icon = MODE_ICON[m];
          return (
            <button
              key={m}
              type="button"
              aria-pressed={st?.mode === m}
              disabled={busy || !st}
              onClick={() => void pick(m)}
              className={`hud-button flex flex-col items-center gap-1.5 !py-3 ${st?.mode === m ? 'border-accent text-accent' : ''}`}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {MODES[m].label}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] leading-snug text-text-muted">
        {st?.mode ? MODES[st.mode].about : 'Pick a mode, or choose a power plan below.'}
      </p>
      <label className="micro-label mt-4 block" htmlFor="eng-plan">
        Windows power plan
      </label>
      <select
        id="eng-plan"
        className="mt-1 h-8 w-full rounded-[6px] border border-line bg-panel-raised px-2 font-mono text-[12px] text-text-primary focus:border-accent focus:outline-none"
        value={plan?.guid ?? ''}
        disabled={busy || !st?.plans.length}
        onChange={async (e) => {
          setBusy(true);
          try {
            setResult(await window.arc.hardware.plan(e.target.value));
            await refresh();
          } finally {
            setBusy(false);
          }
        }}
      >
        {(st?.plans ?? []).map((p) => (
          <option key={p.guid} value={p.guid}>
            {p.name}
          </option>
        ))}
      </select>
      <Result r={result} />
      <p className="micro-label mt-3">
        Say “{an()}, turbo mode” or “{an()}, make the fans quiet”.
      </p>
    </Panel>
  );
}

function GpuPanel({ st, refresh }: { st: HardwareStatus | null; refresh(): Promise<void> }) {
  const g = st?.gpu ?? null;
  const [watts, setWatts] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LightsResult | null>(null);
  const min = g?.minLimitW ?? 0;
  const max = g?.defaultLimitW ?? 0;
  const shown = watts ?? g?.limitW ?? max;
  const lowered = !!g?.limitW && !!g.defaultLimitW && g.limitW < g.defaultLimitW - 1;

  const apply = async (w: number | 'default'): Promise<void> => {
    const ok = await askConfirm(
      w === 'default'
        ? {
            title: `Back to the normal ${Math.round(max)} W?`,
            body: 'Windows will ask you to confirm.',
            confirm: 'Back to normal',
          }
        : {
            title: `Limit the graphics card to ${w} W?`,
            body: `Normal is ${Math.round(max)} W. It runs cooler and quieter, a little slower in games. Windows will ask you to confirm, and it goes back to normal when the PC restarts.`,
            confirm: `Limit to ${w} W`,
          },
    );
    if (!ok) return;
    setBusy(true);
    try {
      setResult(await window.arc.hardware.gpuPower(w));
      setWatts(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      code="ENG.02"
      title="Graphics card"
      chip={
        g ? (
          <Chip tone={(g.tempC ?? 0) >= 83 ? 'alert' : (g.tempC ?? 0) >= 75 ? 'amber' : 'ok'}>
            {g.tempC === null ? '—' : `${Math.round(g.tempC)}°C`}
          </Chip>
        ) : (
          <Chip tone="muted">Not found</Chip>
        )
      }
      className="flex-1"
      bodyClassName="flex flex-col overflow-y-auto"
    >
      {g ? (
        <>
          <div className="text-[13px] text-text-primary">{g.name}</div>
          <div className="mt-3 grid grid-cols-3 gap-4">
            <Figure label="Temperature" value={g.tempC} unit="°C" />
            <Figure label="Fan" value={g.fanPct} unit="%" />
            <Figure label="Use" value={g.usePct} unit="%" />
            <Figure label="Power" value={g.powerW} unit="W" />
            <Figure label="Clock" value={g.clockMHz} unit="MHz" />
            <Figure
              label="Memory"
              value={g.memUsedMB === null ? null : g.memUsedMB / 1024}
              unit={`of ${g.memTotalMB ? Math.round(g.memTotalMB / 1024) : '?'} GB`}
            />
          </div>
          {min && max ? (
            <>
              <label className="micro-label mt-5 block" htmlFor="eng-gpu-limit">
                Power limit: {Math.round(shown)} W {lowered ? '(lowered)' : '(normal)'}
              </label>
              <input
                id="eng-gpu-limit"
                type="range"
                min={min}
                max={max}
                step={5}
                value={shown}
                disabled={busy}
                onChange={(e) => setWatts(Number(e.target.value))}
                className="mt-2 w-full accent-accent"
              />
              <div className="flex justify-between font-mono text-[10px] text-text-muted">
                <span>{Math.round(min)} W (coolest)</span>
                <span>{Math.round(max)} W (normal, the most allowed)</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="hud-button"
                  disabled={busy || watts === null || Math.abs(watts - (g.limitW ?? 0)) < 1}
                  onClick={() => watts !== null && void apply(Math.round(watts))}
                >
                  Apply limit
                </button>
                <button
                  type="button"
                  className="hud-button inline-flex items-center gap-2"
                  disabled={busy || !lowered}
                  onClick={() => void apply('default')}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden /> Back to normal
                </button>
              </div>
            </>
          ) : null}
          <Result r={result} />
        </>
      ) : (
        <p className="text-[12px] text-text-muted">
          No NVIDIA graphics card found (Engine Room reads it through NVIDIA’s own nvidia-smi).
        </p>
      )}
    </Panel>
  );
}

function CantPanel({ st }: { st: HardwareStatus | null }) {
  return (
    <Panel code="ENG.03" title="Not on this PC" className="shrink-0">
      <p className="text-[12px] leading-snug text-text-muted">
        {an()} only uses official, safe ways in. These aren’t available here:
      </p>
      <ul className="mt-2 space-y-2 text-[12px] leading-snug text-text-primary">
        {(st?.unsupported ?? []).map((u) => (
          <li key={u} className="flex gap-2">
            <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden />
            <span>{u}</span>
          </li>
        ))}
      </ul>
      <p className="micro-label mt-3">Lighting has its own tab: Lights.</p>
    </Panel>
  );
}

export function HardwareTab() {
  const { st, refresh } = useHardware();
  return (
    <Columns
      left={
        <>
          <PcModesPanel refresh={refresh} />
          <ModePanel st={st} refresh={refresh} />
        </>
      }
      center={<GpuPanel st={st} refresh={refresh} />}
      right={<CantPanel st={st} />}
    />
  );
}
