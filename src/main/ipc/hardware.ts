/** Engine Room's channels and the pc_performance tool share one Hardware service. */
import { IPC } from '@shared/ipc';
import type { LightsResult } from '@shared/lights';
import type { PerfMode } from '@shared/hardware';
import type { MainContext } from '../context';
import { Hardware } from '../services/hardware';
import { handle } from './handle';

export function registerHardwareIpc(ctx: MainContext): void {
  const hw = new Hardware();
  const done = async (f: () => Promise<string>): Promise<LightsResult> => {
    try {
      const message = await f();
      ctx.audit.add('action', `Engine Room: ${message}`);
      return { ok: true, message };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };
  ctx.hardware = { tool: (raw) => hw.tool(raw) };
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
