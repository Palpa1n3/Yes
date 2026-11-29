import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { an } from '@renderer/lib/name';
import { Lightbulb, LightbulbOff, Power, ShieldCheck, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Chip } from '@renderer/components/panels/Chip';
import { Panel } from '@renderer/components/panels/Panel';
import {
  type CountAction,
  type CountResult,
  type CountState,
  describeLightSetting,
  toHex,
  parseColor,
  type LightsResult,
  type LightsStatus,
} from '@shared/lights';
import { Columns } from './Columns';

/** Quick colours (names Alton also understands by voice). */
const PRESETS: Array<[string, string]> = [
  ['White', '#ffffff'],
  ['Warm white', '#ffb46b'],
  ['Red', '#ff0000'],
  ['Orange', '#ff6a00'],
  ['Amber', '#ffaa00'],
  ['Yellow', '#ffdd00'],
  ['Lime', '#80ff00'],
  ['Green', '#00ff00'],
  ['Mint', '#50ffb0'],
  ['Teal', '#00b3a4'],
  ['Cyan', '#00ffff'],
  ['Ice blue', '#9fdcff'],
  ['Blue', '#0000ff'],
  ['Indigo', '#4b00ff'],
  ['Purple', '#8000ff'],
  ['Magenta', '#ff00ff'],
  ['Pink', '#ff3fa4'],
];

/** Modes that aren't effects to pick (Alton uses them itself for colour and off). */
const NOT_EFFECTS = /^(direct|off|static|custom)$/i;

function useLights() {
  const [st, setSt] = useState<LightsStatus | null>(null);
  const refresh = useCallback(async () => setSt(await window.arc.lights.status()), []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 15_000);
    return () => clearInterval(t);
  }, [refresh]);
  return { st, refresh };
}

function ResultLine({ r }: { r: LightsResult | null }) {
  if (!r) return null;
  return (
    <div
      role="status"
      className={`mt-3 rounded-[2px] border px-3 py-2 text-[12px] leading-snug ${
        r.ok ? 'border-ok/40 text-text-primary' : 'border-alert/50 text-alert'
      }`}
    >
      {r.message}
      {r.note ? <div className="mt-1 text-text-muted">{r.note}</div> : null}
    </div>
  );
}

/** Counting a header's LEDs: they light one by one; Stop when the last one on your fans or
 *  strip comes on, nudge with − / +, then Save. */
function CountBox({ state, onDone }: { state: CountState; onDone(r: CountResult): void }) {
  const [s, setS] = useState(state);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!s.running) return;
    const t = setInterval(async () => setS((await window.arc.lights.count('state')).state), 250);
    return () => clearInterval(t);
  }, [s.running]);
  const act = async (a: CountAction, n?: number): Promise<void> => {
    setBusy(true);
    try {
      const r = await window.arc.lights.count(a, undefined, n);
      setS(r.state);
      if (a === 'save' || a === 'cancel' || !r.ok) onDone(r);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="mt-3 rounded-[4px] border border-accent/50 p-3"
      role="group"
      aria-label="Counting LEDs"
    >
      <div className="micro-label">Counting {s.zone}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span
          className="numeric text-[36px] font-extralight leading-none text-ice"
          aria-live="polite"
        >
          {s.n}
        </span>
        <span className="text-[12px] text-text-muted">LEDs lit (newest in white)</span>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-text-muted">
        {s.auto
          ? 'Watch your fans or strip on this header. Press Stop the moment the last LED lights up.'
          : 'Adjust until exactly the last LED is lit (white), then Save.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.auto ? (
          <button
            type="button"
            className="hud-button"
            disabled={busy}
            onClick={() => void act('stop')}
          >
            Stop
          </button>
        ) : (
          <>
            <button
              type="button"
              className="hud-button !px-3"
              aria-label="One fewer"
              disabled={busy || s.n <= 0}
              onClick={() => void act('set', s.n - 1)}
            >
              −
            </button>
            <button
              type="button"
              className="hud-button !px-3"
              aria-label="One more"
              disabled={busy || s.n >= s.max}
              onClick={() => void act('set', s.n + 1)}
            >
              +
            </button>
            <button
              type="button"
              className="hud-button"
              disabled={busy || s.n <= 0}
              onClick={() => void act('save')}
            >
              Save {s.n}
            </button>
          </>
        )}
        <button
          type="button"
          className="hud-button"
          disabled={busy}
          onClick={() => void act('cancel')}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function DevicesPanel({ st, refresh }: { st: LightsStatus | null; refresh(): Promise<void> }) {
  const [counting, setCounting] = useState<CountState | null>(null);
  const [countMsg, setCountMsg] = useState<CountResult | null>(null);
  const onCount = async (device: string, zone: string): Promise<void> => {
    setCountMsg(null);
    const r = await window.arc.lights.count('start', device, zone);
    if (r.ok) setCounting(r.state);
    else setCountMsg(r);
  };
  return (
    <Panel
      code="LGT.01"
      title="Devices"
      chip={
        st === null ? (
          <Chip tone="muted">Checking…</Chip>
        ) : st.connected ? (
          <Chip tone="ok">Connected</Chip>
        ) : (
          <Chip tone="alert">Offline</Chip>
        )
      }
      className="shrink-0"
    >
      {st && !st.connected ? (
        <p className="text-[12px] leading-snug text-text-muted">{st.error}</p>
      ) : null}
      <ul className="space-y-3">
        {(st?.devices ?? []).map((d) => (
          <li key={d.name} className="text-[12px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-text-primary">{d.name}</span>
                <span className="micro-label">
                  {d.type} · {d.leds} LED{d.leds === 1 ? '' : 's'}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[11px] text-text-muted">{d.active}</span>
            </div>
            {d.zones.length > 1 ? (
              <ul className="mt-2 space-y-1.5 border-l border-line/60 pl-3">
                {d.zones.map((z) => (
                  <li key={z.name} className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 truncate text-text-muted">{z.name}</span>
                    {z.max > z.min ? (
                      <button
                        type="button"
                        className="hud-button !px-2 !py-0.5"
                        disabled={!!counting?.running}
                        onClick={() => void onCount(d.name, z.name)}
                      >
                        Count LEDs
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] text-text-muted">{z.leds} LEDs</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {counting?.running ? (
        <CountBox
          state={counting}
          onDone={(r) => {
            setCounting(null);
            setCountMsg(r);
            void refresh();
          }}
        />
      ) : null}
      {countMsg?.message ? (
        <p
          role="status"
          className={`mt-3 text-[12px] ${countMsg.ok ? 'text-text-muted' : 'text-alert'}`}
        >
          {countMsg.message}
        </p>
      ) : null}
      {st?.connected && !st.devices.length ? (
        <p className="text-[12px] text-text-muted">
          OpenRGB found no lights. Open OpenRGB once and let it scan.
        </p>
      ) : null}
    </Panel>
  );
}

function ControlPanel({ st, refresh }: { st: LightsStatus | null; refresh(): Promise<void> }) {
  const last = st?.last ?? null;
  const [color, setColor] = useState(
    last?.action === 'color' && last.color ? last.color : '#8000ff',
  );
  const [brightness, setBrightness] = useState(last?.brightness ?? 100);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LightsResult | null>(null);
  const effects = [
    ...new Set((st?.devices ?? []).flatMap((d) => d.modes.filter((m) => !NOT_EFFECTS.test(m)))),
  ];

  const send = async (command: Record<string, unknown>): Promise<void> => {
    setBusy(true);
    try {
      setResult(await window.arc.lights.act(command));
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const disabled = busy || !st?.connected;

  return (
    <Panel
      code="LGT.02"
      title="Colour and effects"
      chip={<Chip tone="muted">Now: {describeLightSetting(last)}</Chip>}
      className="flex-1"
      bodyClassName="flex flex-col overflow-y-auto"
    >
      <div className="flex items-center gap-4">
        <div
          aria-hidden
          className="h-16 w-16 shrink-0 rounded-full border border-line"
          style={{
            background: color,
            opacity: 0.25 + (brightness / 100) * 0.75,
            boxShadow: `0 0 ${8 + brightness / 4}px ${color}`,
          }}
        />
        <div className="grid flex-1 grid-cols-2 gap-2">
          <button
            type="button"
            className="hud-button inline-flex items-center justify-center gap-2"
            disabled={disabled}
            onClick={() => void send({ action: 'on' })}
          >
            <Lightbulb className="h-4 w-4" aria-hidden /> On
          </button>
          <button
            type="button"
            className="hud-button inline-flex items-center justify-center gap-2"
            disabled={disabled}
            onClick={() => void send({ action: 'off' })}
          >
            <LightbulbOff className="h-4 w-4" aria-hidden /> Off
          </button>
        </div>
      </div>

      <div className="micro-label mt-4">Colour</div>
      <div className="mt-2 flex flex-wrap gap-2">
        {PRESETS.map(([name, hex]) => (
          <button
            key={hex}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={color.toLowerCase() === hex}
            disabled={disabled}
            onClick={() => {
              setColor(hex);
              void send({ action: 'color', color: hex, brightness });
            }}
            className={`h-7 w-7 rounded-full border ${
              color.toLowerCase() === hex ? 'border-text-primary ring-2 ring-accent' : 'border-line'
            }`}
            style={{ background: hex }}
          />
        ))}
        <label className="inline-flex items-center gap-2 text-[12px] text-text-muted">
          <input
            type="color"
            value={color}
            disabled={disabled}
            onChange={(e) =>
              setColor(toHex(parseColor(e.target.value) ?? { r: 255, g: 255, b: 255 }))
            }
            className="h-7 w-10 cursor-pointer bg-transparent"
            aria-label="Pick any colour"
          />
          Any colour
        </label>
      </div>

      <label className="micro-label mt-4 block" htmlFor="lights-brightness">
        Brightness: {brightness}%
      </label>
      <input
        id="lights-brightness"
        type="range"
        min={5}
        max={100}
        step={5}
        value={brightness}
        disabled={disabled}
        onChange={(e) => setBrightness(Number(e.target.value))}
        className="mt-2 w-full accent-accent"
      />
      <button
        type="button"
        className="hud-button mt-3 self-start"
        disabled={disabled}
        onClick={() => void send({ action: 'color', color, brightness })}
      >
        Apply colour
      </button>

      {effects.length ? (
        <>
          <div className="micro-label mt-5">Effects</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {effects.map((m) => (
              <button
                key={m}
                type="button"
                className="hud-button !py-0.5"
                aria-pressed={last?.action === 'effect' && last.effect === m}
                disabled={disabled}
                onClick={() => void send({ action: 'effect', effect: m })}
              >
                {m}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <ResultLine r={result} />
    </Panel>
  );
}

function PriorityPanel({ st, refresh }: { st: LightsStatus | null; refresh(): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LightsResult | null>(null);
  const p = st?.priority;
  const asusThere = p && (p.asusService !== 'missing' || p.ambientRunning);

  const change = async (on: boolean): Promise<void> => {
    const ok = await askConfirm(
      on
        ? {
            title: `Give ${an()} priority over your PC lights?`,
            body: `${an()} will pause ASUS’s Aura lighting service (and close ASUS ambient lighting) so they stop changing your lights back. Fan control and the rest of Armoury Crate keep running.\n\nWindows will ask you to confirm. You can hand back at any time.`,
            confirm: 'Give priority',
          }
        : {
            title: 'Hand your lights back to Armoury Crate?',
            body: 'ASUS’s lighting service will start again as it did before. Windows will ask you to confirm.',
            confirm: 'Hand back',
          },
    );
    if (!ok) return;
    setBusy(true);
    try {
      setResult(await window.arc.lights.priority(on));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const svc =
    p?.asusService === 'running'
      ? p.on
        ? 'running again (Armoury Crate restarted it)'
        : 'running, and it changes the lights back'
      : p?.asusService === 'stopped'
        ? 'paused'
        : 'not installed';

  return (
    <Panel
      code="LGT.03"
      title="Priority"
      chip={
        p?.on ? (
          <Chip tone="ok">{an()}</Chip>
        ) : asusThere ? (
          <Chip tone="amber">ASUS</Chip>
        ) : (
          <Chip tone="muted">Clear</Chip>
        )
      }
      className="shrink-0"
    >
      <p className="text-[12px] leading-snug text-text-muted">
        Other lighting software can keep putting its own lighting back, which undoes what {an()}{' '}
        sets. With priority, {an()} pauses ASUS’s lighting parts only and keeps your lighting: after
        start-up, after sleep, and if anything changes it back.
      </p>
      <ul className="mt-3 space-y-1.5 text-[12px]">
        <li className="flex justify-between gap-3">
          <span className="text-text-muted">ASUS Aura lighting service</span>
          <span className="text-right text-text-primary">{p ? svc : '…'}</span>
        </li>
        <li className="flex justify-between gap-3">
          <span className="text-text-muted">ASUS ambient lighting</span>
          <span className="text-right text-text-primary">
            {p ? (p.ambientRunning ? 'running' : 'closed') : '…'}
          </span>
        </li>
        {p?.others.length ? (
          <li className="text-amber">
            Also running: {p.others.join(', ')}. Close {p.others.length === 1 ? 'it' : 'them'} or
            turn off {p.others.length === 1 ? 'its' : 'their'} lighting control.
          </li>
        ) : null}
        <li className="flex justify-between gap-3">
          <span className="text-text-muted">{an()} keeps</span>
          <span className="text-right text-text-primary">
            {describeLightSetting(st?.last ?? null)}
          </span>
        </li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        {p?.on ? (
          <button
            type="button"
            className="hud-button inline-flex items-center gap-2"
            disabled={busy}
            onClick={() => void change(false)}
          >
            <Undo2 className="h-4 w-4" aria-hidden /> Hand back to Armoury Crate
          </button>
        ) : (
          <button
            type="button"
            className="hud-button inline-flex items-center gap-2"
            disabled={busy || !p}
            onClick={() => void change(true)}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden /> Give {an()} priority
          </button>
        )}
        {p?.on && p.asusService === 'running' ? (
          <button
            type="button"
            className="hud-button inline-flex items-center gap-2"
            disabled={busy}
            onClick={() => void change(true)}
          >
            <Power className="h-4 w-4" aria-hidden /> Pause it again
          </button>
        ) : null}
      </div>
      <ResultLine r={result} />
      <p className="micro-label mt-3">
        Say “{an()}, take over the lights” or “make the lights purple”.
      </p>
    </Panel>
  );
}

export function LightsTab() {
  const { st, refresh } = useLights();
  return (
    <Columns
      left={<DevicesPanel st={st} refresh={refresh} />}
      center={<ControlPanel key={st ? 'ready' : 'loading'} st={st} refresh={refresh} />}
      right={<PriorityPanel st={st} refresh={refresh} />}
    />
  );
}
