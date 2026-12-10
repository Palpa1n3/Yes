/** Entering and leaving a PC mode. What the PC was like before is written to disk BEFORE
 *  anything changes, so leaving still puts it back after a crash or restart. */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { HardwareStatus, PerfMode } from '@shared/hardware';
import { PC_MODES, parsePcMode, type PcMode, type PcModeState } from '@shared/pc-modes';
import type { SavedLayout } from '@shared/window-layout';

export interface PcModeDeps {
  file: string;
  hardware: {
    status(): Promise<HardwareStatus>;
    setMode(mode: PerfMode): Promise<string>;
    setPlan(guid: string): Promise<string>;
    setGpuLimit(watts: number): Promise<string>;
  };
  gaming: { get(): { active: boolean }; start(): Promise<void>; stop(): Promise<void> };
  windows: {
    /** Restore the layout of that name; null when there isn't one. */
    arrange(name: string): Promise<{ moved: number; before: SavedLayout } | null>;
    restore(layout: SavedLayout): Promise<void>;
  };
}

interface Before {
  mode: PcMode;
  since: number;
  plan: string | null;
  gpuLimitW: number | null;
  startedGaming: boolean;
  layout: SavedLayout | null;
}

export interface ModeResult {
  ok: boolean;
  message: string;
}

const why = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export class PcModes {
  private busy = false;

  constructor(private readonly d: PcModeDeps) {}

  private read(): Before | null {
    try {
      const b = JSON.parse(readFileSync(this.d.file, 'utf8')) as Before;
      return parsePcMode(b.mode) ? b : null;
    } catch {
      return null;
    }
  }

  private write(b: Before): void {
    writeFileSync(this.d.file, JSON.stringify(b));
  }

  state(): PcModeState {
    const b = this.read();
    return {
      mode: b?.mode ?? null,
      label: b ? PC_MODES[b.mode].label : null,
      since: b?.since ?? 0,
    };
  }

  private async once(f: () => Promise<ModeResult>): Promise<ModeResult> {
    if (this.busy) return { ok: false, message: 'Still changing mode. Try again in a moment.' };
    this.busy = true;
    try {
      return await f();
    } catch (err) {
      return { ok: false, message: why(err) };
    } finally {
      this.busy = false;
    }
  }

  enter(mode: PcMode): Promise<ModeResult> {
    return this.once(async () => {
      if (this.read()) {
        const left = await this.leave();
        if (!left.ok) return left;
      }
      const st = await this.d.hardware.status();
      const before: Before = {
        mode,
        since: Date.now(),
        plan: st.plans.find((p) => p.active)?.guid ?? null,
        gpuLimitW: st.gpu?.limitW ?? null,
        startedGaming: mode === 'gaming' && !this.d.gaming.get().active,
        layout: null,
      };
      this.write(before);
      const done: string[] = [];
      try {
        if (mode === 'gaming') {
          await this.d.gaming.start();
          done.push('gaming mode started');
        } else {
          const perf = mode === 'quiet' ? 'silent' : mode === 'work' ? 'balanced' : 'turbo';
          done.push(await this.d.hardware.setMode(perf));
        }
        if (mode === 'work') {
          const r = await this.d.windows.arrange('Work');
          if (r) {
            this.write({ ...before, layout: r.before });
            done.push(`moved ${r.moved} window${r.moved === 1 ? '' : 's'}`);
          }
        }
      } catch (err) {
        // Part of it may have happened (a refused Windows prompt): put it all back.
        await this.leave();
        return { ok: false, message: `${PC_MODES[mode].label} mode not started: ${why(err)}` };
      }
      return { ok: true, message: `${PC_MODES[mode].label} mode on: ${done.join(', ')}` };
    });
  }

  exit(): Promise<ModeResult> {
    return this.once(() => this.leave());
  }

  private async leave(): Promise<ModeResult> {
    const b = this.read();
    if (!b) return { ok: true, message: 'No mode is on.' };
    const failed: string[] = [];
    const attempt = async (what: string, f: () => Promise<unknown>): Promise<void> => {
      try {
        await f();
      } catch (err) {
        failed.push(`${what} (${why(err)})`);
      }
    };
    if (b.startedGaming) await attempt('gaming mode', () => this.d.gaming.stop());
    if (b.layout) {
      const layout = b.layout;
      await attempt('the windows', () => this.d.windows.restore(layout));
    }
    const st = await this.d.hardware.status();
    const { plan, gpuLimitW } = b;
    if (plan && st.plans.find((p) => p.active)?.guid !== plan)
      await attempt('the power plan', () => this.d.hardware.setPlan(plan));
    if (gpuLimitW && st.gpu?.limitW && Math.abs(st.gpu.limitW - gpuLimitW) >= 1)
      await attempt('the graphics card limit', () => this.d.hardware.setGpuLimit(gpuLimitW));
    // Check it really went back.
    const after = await this.d.hardware.status();
    if (plan && after.plans.find((p) => p.active)?.guid !== plan && !failed.length)
      failed.push('the power plan');
    if (failed.length)
      return { ok: false, message: `Couldn’t put back ${failed.join(', ')}. Try leaving again.` };
    rmSync(this.d.file, { force: true });
    return { ok: true, message: `${PC_MODES[b.mode].label} mode off: settings put back.` };
  }
}
