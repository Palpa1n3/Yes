/** Engine Room: performance modes, power plans and the graphics card's power limit, through
 *  powercfg and nvidia-smi only (see shared/hardware.ts for what's supported and why). Plans
 *  change without admin rights; a GPU power limit needs one Windows admin prompt (the user's
 *  approval), only ever lowers the limit (never above the card's default) and NVIDIA resets it
 *  at restart. */
import { execFile } from 'node:child_process';
import {
  MODES,
  NVIDIA_QUERY,
  currentMode,
  gpuLimitFor,
  parseNvidiaSmi,
  parsePowerPlans,
  planFor,
  safeGpuLimit,
  unsupportedFeatures,
  type HardwareStatus,
  type PerfMode,
} from '@shared/hardware';
import { runElevated } from './light-priority';

type Run = (file: string, args: string[]) => Promise<string>;

const run: Run = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 10_000 }, (_e, out) =>
      resolve(String(out ?? '')),
    );
  });

export class Hardware {
  constructor(
    private readonly d: {
      run?: Run;
      elevated?: (script: string) => Promise<void>;
      laptop?: boolean;
    } = {},
  ) {}

  private get exec(): Run {
    return this.d.run ?? run;
  }

  async status(): Promise<HardwareStatus> {
    const [smi, list] = await Promise.all([
      this.exec('nvidia-smi', [`--query-gpu=${NVIDIA_QUERY}`, '--format=csv,noheader,nounits']),
      this.exec('powercfg', ['/list']),
    ]);
    const gpu = parseNvidiaSmi(smi);
    const plans = parsePowerPlans(list);
    return {
      gpu,
      plans,
      mode: currentMode(plans, gpu),
      unsupported: unsupportedFeatures({ gpu, laptop: this.d.laptop ?? false }),
    };
  }

  /** Switch to a Windows power plan (no admin needed). */
  async setPlan(guid: string): Promise<string> {
    const st = await this.status();
    const plan = st.plans.find((p) => p.guid === guid.toLowerCase());
    if (!plan) throw new Error('That power plan isn’t on this PC.');
    await this.exec('powercfg', ['/setactive', plan.guid]);
    return `Power plan: ${plan.name}.`;
  }

  /** Set the graphics card's power limit (kept between its minimum and its default). */
  async setGpuLimit(watts: number | 'default'): Promise<string> {
    const st = await this.status();
    if (!st.gpu) throw new Error('No NVIDIA graphics card found.');
    const w = safeGpuLimit(
      watts === 'default' ? (st.gpu.defaultLimitW ?? 0) : Number(watts),
      st.gpu,
    );
    if (w === null) throw new Error('The graphics card doesn’t report its power limits.');
    if (st.gpu.limitW !== null && Math.abs(st.gpu.limitW - w) < 1)
      return `The graphics card is already at ${w} W.`;
    // A number only: nothing from outside goes into the command.
    await (this.d.elevated ?? runElevated)(`& nvidia-smi -pl ${String(w)}`);
    return w === Math.round(st.gpu.defaultLimitW ?? 0)
      ? `Graphics card back to its normal ${w} W power limit.`
      : `Graphics card limited to ${w} W (normal: ${Math.round(st.gpu.defaultLimitW ?? 0)} W). It goes back to normal when the PC restarts.`;
  }

  /** Silent / balanced / turbo: the plan, then the GPU limit (a Windows prompt only if it has to
   *  change). */
  async setMode(mode: PerfMode): Promise<string> {
    const st = await this.status();
    const plan = planFor(mode, st.plans);
    const done: string[] = [];
    if (plan) {
      if (!plan.active) await this.exec('powercfg', ['/setactive', plan.guid]);
      done.push(`power plan ${plan.name}`);
    }
    const want = gpuLimitFor(mode, st.gpu);
    if (st.gpu && want !== null) {
      if (st.gpu.limitW === null || Math.abs(st.gpu.limitW - want) >= 1) {
        await (this.d.elevated ?? runElevated)(`& nvidia-smi -pl ${String(want)}`);
      }
      done.push(`graphics card at ${want} W`);
    }
    if (!done.length) throw new Error('Nothing on this PC can change for that mode.');
    return `${MODES[mode].label} mode: ${done.join(', ')}.`;
  }

  /** For the pc_performance tool. */
  async tool(raw: unknown): Promise<unknown> {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    try {
      if (o.action === 'mode') {
        const m = String(o.mode ?? '').toLowerCase();
        const mode: PerfMode | null = /silent|quiet|eco|cool/.test(m)
          ? 'silent'
          : /turbo|performance|max|fast|game/.test(m)
            ? 'turbo'
            : /balanced|normal|default/.test(m)
              ? 'balanced'
              : null;
        if (!mode) return { error: 'Modes are silent, balanced and turbo.' };
        return { result: await this.setMode(mode) };
      }
      if (o.action === 'gpu_power')
        return {
          result: await this.setGpuLimit(o.watts === 'default' ? 'default' : Number(o.watts)),
        };
      if (o.action === 'reset') return { result: await this.setMode('balanced') };
      const st = await this.status();
      return {
        mode: st.mode,
        plan: st.plans.find((p) => p.active)?.name ?? null,
        gpu: st.gpu,
        cannot: st.unsupported,
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }
}
