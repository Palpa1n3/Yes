/** The Lights tab and the pc_lights tool share one controller. Alton remembers the lighting you
 *  last set and puts it back after start-up and sleep. With priority on (ASUS's own lighting
 *  paused), it checks every minute that nothing has taken the lights back. */
import { execFile } from 'node:child_process';
import { powerMonitor } from 'electron';
import { IPC } from '@shared/ipc';
import {
  commandFor,
  findRivals,
  lightsResult,
  settingFromCommand,
  zoneKey,
  stillApplied,
  tasklistNames,
  type CountResult,
  type LightsResult,
  type LightsStatus,
  oldZoneKey,
} from '@shared/lights';
import type { MainContext } from '../context';
import { LightPriority } from '../services/light-priority';
import { LedCounter } from '../services/led-counter';
import { PcLights } from '../services/openrgb';
import { handle } from './handle';

export function registerLightsIpc(ctx: MainContext): void {
  const processNames = (): Promise<string[]> =>
    new Promise((resolve) => {
      execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 8000 }, (e, out) =>
        resolve(e ? [] : tasklistNames(String(out))),
      );
    });

  const lights = new PcLights({
    // Other lighting apps running may take some lights back (ASUS's too, unless paused).
    rivals: async () => {
      const found = findRivals(await processNames());
      return ctx.settings.get().lightsPriority
        ? found.filter((r) => !r.pausable).map((r) => r.name)
        : found.map((r) => r.name);
    },
  });

  const priority = new LightPriority({
    isOn: () => ctx.settings.get().lightsPriority,
    save: (on, asusStart) =>
      ctx.settings.set(
        asusStart ? { lightsPriority: on, lightsAsusStart: asusStart } : { lightsPriority: on },
      ),
    savedStart: () => ctx.settings.get().lightsAsusStart,
  });

  /** A pc_lights command (from the tab, the chat or voice). Remembers what it set. */
  const act = async (raw: unknown): Promise<unknown> => {
    const args = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    if (args.action === 'priority' || args.action === 'hand_back')
      return setPriority(args.action === 'priority').then((r) =>
        r.ok ? { result: r.message } : { error: r.message },
      );
    const r = await lights.tool(args);
    if (r && typeof r === 'object' && !('error' in r)) {
      const next = settingFromCommand(args, ctx.settings.get().lightsLast);
      if (next) ctx.settings.set({ lightsLast: next });
    }
    return r;
  };

  const setPriority = async (on: boolean): Promise<LightsResult> => {
    try {
      let message = on ? await priority.take() : await priority.giveBack();
      // Taking priority: put your lighting on now and check OpenRGB really took it.
      const last = ctx.settings.get().lightsLast;
      if (on && last) {
        const r = lightsResult(await lights.tool(commandFor(last)));
        message += r.ok
          ? ' Your lighting is applied.'
          : ` But your lighting didn’t apply: ${r.message}`;
      }
      ctx.audit.add('action', `Lights: ${message}`);
      return { ok: true, message };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Failures are recorded too (before, a failed attempt left no trace).
      ctx.audit.add(
        'action',
        `Lights: ${on ? 'taking' : 'handing back'} priority failed: ${message}`,
        false,
      );
      ctx.errors.add('warn', 'lights', `Priority ${on ? 'take' : 'hand-back'} failed: ${message}`);
      return { ok: false, message };
    }
  };

  /** Put the remembered lighting back (force: even if it looks applied). */
  let keeping = false;
  const keep = async (force = false): Promise<void> => {
    const last = ctx.settings.get().lightsLast;
    // Not while LEDs are being counted (that lights them one by one on purpose).
    if (keeping || !last || counter.running) return;
    keeping = true;
    try {
      const closed = ctx.settings.get().lightsPriority
        ? await priority.closeAmbient().catch(() => false)
        : false;
      if (!force && !closed) {
        const st = await lights.status();
        if (!st.connected || stillApplied(last, st.devices)) return;
      }
      const r = await lights.tool(commandFor(last));
      if (r && typeof r === 'object' && 'error' in r)
        ctx.errors.add('warn', 'lights', `Couldn't put the lighting back: ${String(r.error)}`);
    } catch (err) {
      ctx.errors.add('warn', 'lights', `Lighting check failed: ${String(err)}`.slice(0, 300));
    } finally {
      keeping = false;
    }
  };

  ctx.lights = { act, priority: setPriority };

  handle(IPC.lights.status, async (): Promise<LightsStatus> => {
    const [st, pr] = await Promise.all([lights.status(), priority.status()]);
    return { ...st, last: ctx.settings.get().lightsLast, priority: pr };
  });
  handle(IPC.lights.act, async (command) => lightsResult(await act(command)));
  handle(IPC.lights.priority, (on) => setPriority(on === true));
  // Counting a header's LEDs (one by one, the user says when the last one is on).
  const counter = new LedCounter();
  const restore = async (): Promise<void> => {
    const last = ctx.settings.get().lightsLast;
    if (last) await lights.tool(commandFor(last));
  };
  handle(IPC.lights.count, async (action, device, zone): Promise<CountResult> => {
    const out = (ok: boolean, message: string): CountResult => ({
      ok,
      message,
      state: counter.state(),
    });
    try {
      if (action === 'start') return out(true, await counter.start(String(device), String(zone)));
      if (action === 'stop') return out(true, `Stopped at ${counter.stop().n}.`);
      if (action === 'set') return out(true, `${counter.set(Number(zone)).n} lit.`);
      if (action === 'save' || action === 'cancel') {
        const st = counter.state();
        const saved = await counter.finish(action === 'save');
        if (saved !== null) {
          ctx.settings.set({
            lightsZoneSizes: {
              ...ctx.settings.get().lightsZoneSizes,
              [zoneKey(st.device, st.zone)]: saved,
            },
          });
          ctx.audit.add('action', `Lights: counted ${saved} LEDs on ${st.zone}`);
        }
        await restore();
        return out(
          true,
          saved !== null
            ? `${st.zone} has ${saved} LEDs. Saved, and your lighting is back.`
            : 'Cancelled: nothing changed, and your lighting is back.',
        );
      }
      return out(true, '');
    } catch (err) {
      if (counter.running) await counter.finish(false).catch(() => null);
      await restore().catch(() => undefined);
      return out(false, err instanceof Error ? err.message : String(err));
    }
  });
  handle(IPC.lights.zoneSize, async (device, zone, leds): Promise<LightsResult> => {
    const n = Math.round(Number(leds));
    const key = zoneKey(String(device), String(zone));
    const sizes = { ...ctx.settings.get().lightsZoneSizes };
    if (!(n >= 0 && n <= 300))
      return { ok: false, message: 'Enter a number of LEDs from 1 to 300.' };
    if (n === 0) {
      ctx.settings.set({
        lightsZoneSizes: Object.fromEntries(
          Object.entries(sizes).filter(([k]) => k !== key && k !== oldZoneKey(key)),
        ),
      });
      return { ok: true, message: `Forgot the LED count for ${String(zone)}.` };
    }
    const r = await lights.applyZoneSizes({ [key]: n });
    if (r.failed.length)
      return { ok: false, message: `OpenRGB didn’t take it: ${r.failed.join('; ')}.` };
    sizes[key] = n;
    ctx.settings.set({ lightsZoneSizes: sizes });
    ctx.audit.add('action', `Lights: ${String(zone)} set to ${n} LEDs`);
    // Put the current lighting back on so the newly counted LEDs get it too.
    const last = ctx.settings.get().lightsLast;
    if (last) await lights.tool(commandFor(last));
    return {
      ok: true,
      message: `${String(zone)} now has ${n} LEDs in OpenRGB${last ? ', and your lighting is on them' : ''}.`,
    };
  });

  // Start-up and wake from sleep: the board may have gone back to its own lighting.
  setTimeout(() => void keep(true), 20_000).unref?.();
  powerMonitor.on('resume', () => setTimeout(() => void keep(true), 8_000));
  // With priority: check every minute.
  setInterval(() => {
    if (ctx.settings.get().lightsPriority) void keep();
  }, 60_000).unref?.();
}
