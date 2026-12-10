/** Engine Room's channels and the pc_performance tool share one Hardware service. */
import { join } from 'node:path';
import { app } from 'electron';
import { IPC } from '@shared/ipc';
import { PC_MODES, parsePcMode } from '@shared/pc-modes';
import { PcModes } from '../services/pc-modes';
import type { GamingMode } from '../services/gaming';
import { layoutWindows } from '../services/windows';
import type { LightsResult } from '@shared/lights';
import type { PerfMode } from '@shared/hardware';
import type { MainContext } from '../context';
import { Hardware } from '../services/hardware';
import { handle } from './handle';

export function registerHardwareIpc(ctx: MainContext, gaming: GamingMode): void {
  const hw = new Hardware();
  const userData = app.getPath('userData');
  const modes = new PcModes({
    file: join(userData, 'pc-mode.json'),
    hardware: hw,
    gaming,
    windows: layoutWindows(join(userData, 'window-layouts.json')),
  });
  const logged = async (
    f: Promise<{ ok: boolean; message: string }>,
  ): Promise<{ ok: boolean; message: string }> => {
    const r = await f;
    ctx.audit.add('action', r.message, r.ok);
    return r;
  };
  /** The modes part of the pc_performance tool. */
  const modeTool = async (o: Record<string, unknown>): Promise<unknown> => {
    if (o.action === 'exit') return logged(modes.exit());
    const mode = parsePcMode(o.mode);
    if (o.action === 'preview')
      return {
        on: modes.state().label,
        would: mode ? PC_MODES[mode] : Object.values(PC_MODES),
      };
    if (!mode) return { error: 'Modes are gaming, work, quiet and performance.' };
    return logged(modes.enter(mode));
  };
  const done = async (f: () => Promise<string>): Promise<LightsResult> => {
    try {
      const message = await f();
      ctx.audit.add('action', `Engine Room: ${message}`);
      return { ok: true, message };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };
  ctx.hardware = {
    tool: (raw) => {
      const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      return ['preview', 'enter', 'exit'].includes(String(o.action)) ? modeTool(o) : hw.tool(raw);
    },
  };
  handle(IPC.hardware.pcMode, async (action, mode) => {
    const m = parsePcMode(mode);
    let result: { ok: boolean; message: string } | undefined;
    if (action === 'exit') result = await logged(modes.exit());
    else if (action === 'enter' && m) result = await logged(modes.enter(m));
    return { state: modes.state(), result };
  });
  handle(IPC.hardware.status, () => hw.status());
  handle(IPC.hardware.mode, (m) =>
    done(() =>
      ['silent', 'balanced', 'turbo'].includes(String(m))
        ? hw.setMode(m as PerfMode)
        : Promise.reject(new Error('Unknown mode.')),
    ),
  );
  handle(IPC.hardware.plan, (g) => done(() => hw.setPlan(String(g))));
  handle(IPC.hardware.gpuPower, (w) =>
    done(() => hw.setGpuLimit(w === 'default' ? 'default' : Number(w))),
  );
}
