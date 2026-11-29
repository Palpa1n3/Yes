/** Engine Room: Alton's own hardware page. Only official, documented interfaces: Windows power
 *  plans (powercfg) and NVIDIA's nvidia-smi. Fan speeds/curves, CPU temperature and overclocking
 *  have no safe official interface on this kind of PC, so they aren't offered. The GPU power
 *  limit can only go down from the card's default (never above), asks first, and NVIDIA resets
 *  it when the PC restarts. Pure; tested in tests/hardware.test.ts. */

export interface GpuInfo {
  name: string;
  tempC: number | null;
  fanPct: number | null;
  powerW: number | null;
  limitW: number | null;
  defaultLimitW: number | null;
  minLimitW: number | null;
  maxLimitW: number | null;
  clockMHz: number | null;
  memClockMHz: number | null;
  usePct: number | null;
  memUsedMB: number | null;
  memTotalMB: number | null;
}

export interface PowerPlan {
  guid: string;
  name: string;
  active: boolean;
}

export type PerfMode = 'silent' | 'balanced' | 'turbo';

export interface HardwareStatus {
  gpu: GpuInfo | null;
  plans: PowerPlan[];
  mode: PerfMode | null;
  /** Plain words: what this PC can't do here, and why. */
  unsupported: string[];
}

/** The query nvidia-smi is asked (one CSV line per GPU, no header, no units). */
export const NVIDIA_QUERY =
  'name,temperature.gpu,fan.speed,power.draw,power.limit,power.default_limit,power.min_limit,power.max_limit,clocks.gr,clocks.mem,utilization.gpu,memory.used,memory.total';

const n = (s: string | undefined): number | null => {
  const v = Number.parseFloat(String(s ?? '').trim());
  return Number.isFinite(v) ? v : null;
};

/** `nvidia-smi --query-gpu=<NVIDIA_QUERY> --format=csv,noheader,nounits` → the first GPU. */
export function parseNvidiaSmi(out: string): GpuInfo | null {
  const line = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !/^name\b/i.test(l));
  if (!line) return null;
  const f = line.split(',').map((x) => x.trim());
  if (f.length < 13 || !f[0]) return null;
  return {
    name: f[0],
    tempC: n(f[1]),
    fanPct: n(f[2]),
    powerW: n(f[3]),
    limitW: n(f[4]),
    defaultLimitW: n(f[5]),
    minLimitW: n(f[6]),
    maxLimitW: n(f[7]),
    clockMHz: n(f[8]),
    memClockMHz: n(f[9]),
    usePct: n(f[10]),
    memUsedMB: n(f[11]),
    memTotalMB: n(f[12]),
  };
}

/** `powercfg /list` → the power plans. */
export function parsePowerPlans(out: string): PowerPlan[] {
  const plans: PowerPlan[] = [];
  for (const l of out.split(/\r?\n/)) {
    const m =
      /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s+\(([^)]+)\)\s*(\*)?/i.exec(
        l,
      );
    if (m?.[1] && m[2]) plans.push({ guid: m[1].toLowerCase(), name: m[2].trim(), active: !!m[3] });
  }
  return plans;
}

/** Windows' built-in plans (the same GUIDs on every PC). */
export const PLAN = {
  powerSaver: 'a1841308-3541-4fab-bc81-f71556f20b4a',
  balanced: '381b4222-f694-41f0-9685-ff5bb260df2e',
  high: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c',
  ultimate: 'e9a42b02-d5df-448d-aa00-03f14749eb61',
} as const;

export const MODES: Record<PerfMode, { label: string; about: string }> = {
  silent: {
    label: 'Silent',
    about:
      'Power saver plan, and the graphics card held to a lower power limit: cooler and quieter (the GPU fans spin less), a little slower in games.',
  },
  balanced: {
    label: 'Balanced',
    about: 'Windows Balanced plan, graphics card at its normal power limit.',
  },
  turbo: {
    label: 'Turbo',
    about:
      'Highest-performance Windows plan, graphics card at its normal power limit (never above it).',
  },
};

/** The plan a mode uses on this PC (the best one installed). */
export function planFor(mode: PerfMode, plans: PowerPlan[]): PowerPlan | null {
  const by = (guid: string): PowerPlan | undefined => plans.find((p) => p.guid === guid);
  const named = (re: RegExp): PowerPlan | undefined => plans.find((p) => re.test(p.name));
  if (mode === 'silent') return by(PLAN.powerSaver) ?? named(/power saver/i) ?? null;
  if (mode === 'balanced') return by(PLAN.balanced) ?? named(/^balanced$/i) ?? null;
  return (
    by(PLAN.ultimate) ??
    named(/ultimate performance/i) ??
    by(PLAN.high) ??
    named(/high performance/i) ??
    null
  );
}

/** A GPU power limit kept within the safe range: from the card's minimum up to its DEFAULT
 *  (never above, so nothing here overclocks). null when the card doesn't report its limits. */
export function safeGpuLimit(watts: number, gpu: GpuInfo | null): number | null {
  if (!gpu?.minLimitW || !gpu.defaultLimitW || !Number.isFinite(watts)) return null;
  return Math.round(Math.max(gpu.minLimitW, Math.min(gpu.defaultLimitW, watts)));
}

/** The GPU limit a mode wants: silent 75% of default (not below the card's minimum). */
export function gpuLimitFor(mode: PerfMode, gpu: GpuInfo | null): number | null {
  if (!gpu?.defaultLimitW) return null;
  return safeGpuLimit(mode === 'silent' ? gpu.defaultLimitW * 0.75 : gpu.defaultLimitW, gpu);
}

/** Which mode the PC is in now (null: a mix, e.g. a custom plan). */
export function currentMode(plans: PowerPlan[], gpu: GpuInfo | null): PerfMode | null {
  const active = plans.find((p) => p.active);
  if (!active) return null;
  const gpuLow = !!gpu?.limitW && !!gpu.defaultLimitW && gpu.limitW < gpu.defaultLimitW - 1;
  for (const m of ['silent', 'balanced', 'turbo'] as const) {
    if (planFor(m, plans)?.guid !== active.guid) continue;
    if (m === 'silent' || !gpuLow) return m;
  }
  return null;
}

/** What this PC can't do from Alton, in plain words. */
export function unsupportedFeatures(o: { gpu: GpuInfo | null; laptop: boolean }): string[] {
  const out = [
    'Case and CPU fan speeds and fan curves: the motherboard’s fan chip has no official way in (only Armoury Crate’s own service, or kernel drivers that can harm a PC). Silent mode quietens the graphics card’s fans instead.',
    'CPU temperature: Windows doesn’t share it without a kernel driver.',
    'Overclocking: not offered. The graphics card never goes above its normal power limit, and the Ryzen 7 7800X3D can’t be overclocked anyway.',
  ];
  if (!o.laptop) out.push('Battery charge limit: this PC is a desktop (no battery).');
  if (!o.gpu)
    out.push(
      'Graphics card details: no NVIDIA card with nvidia-smi found (AMD cards have no command-line tool).',
    );
  return out;
}
