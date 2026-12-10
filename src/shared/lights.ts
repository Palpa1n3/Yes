/** PC lighting (RGB): colour names, brightness, and picking devices by name. The lights are
 *  controlled through OpenRGB (services/openrgb.ts). Pure; tested in tests/lights.test.ts. */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface LightDevice {
  index: number;
  name: string;
  /** e.g. "Motherboard", "DRAM", "Mouse". */
  type: string;
  leds: number;
}

/** OpenRGB's device types. */
export const DEVICE_TYPES = [
  'Motherboard',
  'DRAM',
  'GPU',
  'Cooler',
  'LED strip',
  'Keyboard',
  'Mouse',
  'Mouse mat',
  'Headset',
  'Headset stand',
  'Gamepad',
  'Light',
  'Speaker',
  'Virtual',
  'Storage',
  'Case',
  'Microphone',
  'Accessory',
  'Keypad',
  'Laptop',
  'Monitor',
];

const NAMED: Record<string, string> = {
  white: 'ffffff',
  'warm white': 'ffb46b',
  warm: 'ffb46b',
  'cool white': 'd6e4ff',
  red: 'ff0000',
  green: '00ff00',
  blue: '0000ff',
  'light blue': '4fc3ff',
  'sky blue': '4fc3ff',
  cyan: '00ffff',
  teal: '00b3a4',
  turquoise: '30e0c8',
  purple: '8000ff',
  violet: 'a050ff',
  magenta: 'ff00ff',
  pink: 'ff3fa4',
  'hot pink': 'ff1493',
  orange: 'ff6a00',
  amber: 'ffaa00',
  yellow: 'ffdd00',
  gold: 'ffc400',
  lime: '80ff00',
  mint: '50ffb0',
  indigo: '4b00ff',
  'deep blue': '0010ff',
  'ice blue': '9fdcff',
};

/** "red", "#ff8800", "ff8800", "rgb(255, 136, 0)" → colour (null if not understood). */
export function parseColor(input: string): Rgb | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const hex = NAMED[s] ?? NAMED[s.replace(/ colou?r$/, '')] ?? /^#?([0-9a-f]{6})$/.exec(s)?.[1];
  if (hex)
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
    };
  const m = /^rgb\(?\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)?$/.exec(s);
  if (m) {
    const [r, g, b] = [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
    return { r: r ?? 0, g: g ?? 0, b: b ?? 0 };
  }
  return null;
}

export const toHex = (c: Rgb): string =>
  `#${[c.r, c.g, c.b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

/** A colour at a brightness (0–100). */
export function atBrightness(c: Rgb, pct: number): Rgb {
  const k = Math.max(0, Math.min(100, pct)) / 100;
  return { r: Math.round(c.r * k), g: Math.round(c.g * k), b: Math.round(c.b * k) };
}

const ALIASES: Record<string, string[]> = {
  ram: ['dram', 'memory', 'ram'],
  memory: ['dram', 'memory', 'ram'],
  motherboard: ['motherboard', 'mainboard', 'aura'],
  'graphics card': ['gpu', 'graphics'],
  gpu: ['gpu', 'graphics'],
  fans: ['cooler', 'fan', 'led strip'],
  fan: ['cooler', 'fan'],
  cooler: ['cooler', 'aio'],
  strip: ['led strip', 'strip'],
  keyboard: ['keyboard'],
  mouse: ['mouse'],
  headset: ['headset'],
  ssd: ['storage', 'ssd'],
  storage: ['storage', 'ssd'],
  case: ['case'],
};

/** The devices a phrase means ("RAM", "the mouse", "Razer"); every device for ""/"all". */
export function matchDevices<T extends LightDevice>(devices: T[], query = ''): T[] {
  const q = query
    .trim()
    .toLowerCase()
    .replace(/^(the|my)\s+/, '')
    .replace(/\s+(lights?|leds?|rgb)$/, '');
  if (!q || /^(all|everything|pc|computer|every ?thing)$/.test(q)) return devices;
  const words = ALIASES[q] ?? [q];
  return devices.filter((d) => {
    const hay = `${d.name} ${d.type}`.toLowerCase();
    return words.some((w) => hay.includes(w));
  });
}

/* ── The Lights tab: what Alton keeps applying, and other lighting apps ─────────────────── */

/** The lighting Alton re-applies (after start-up, after sleep, and while it has priority). */
export interface LightSetting {
  action: 'color' | 'effect' | 'off';
  /** #rrggbb, for 'color'. */
  color?: string;
  /** 1–100, for 'color'. */
  brightness?: number;
  /** The device's own effect name, for 'effect'. */
  effect?: string;
  /** Which lights ('' = all). */
  device?: string;
  at: number;
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** A stored setting, checked (null if it isn't one). */
export function sanitizeLightSetting(raw: unknown): LightSetting | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const device = str(o.device, 60);
  const at = typeof o.at === 'number' && o.at > 0 ? o.at : Date.now();
  if (o.action === 'off') return { action: 'off', device, at };
  if (o.action === 'effect') {
    const effect = str(o.effect, 40).trim();
    const c = parseColor(str(o.color, 20));
    return effect
      ? { action: 'effect', effect, device, at, ...(c ? { color: toHex(c) } : {}) }
      : null;
  }
  if (o.action === 'color') {
    const c = parseColor(str(o.color, 20));
    if (!c) return null;
    const b = typeof o.brightness === 'number' ? o.brightness : 100;
    return {
      action: 'color',
      color: toHex(c),
      brightness: Math.max(1, Math.min(100, Math.round(b))),
      device,
      at,
    };
  }
  return null;
}

/** What to remember after a successful pc_lights command (null: nothing to remember). */
export function settingFromCommand(
  args: Record<string, unknown>,
  last: LightSetting | null,
  now = Date.now(),
): LightSetting | null {
  const device = str(args.device, 60);
  switch (args.action) {
    case 'off':
      return { action: 'off', device, at: now };
    case 'effect':
      // The effect's colour (Breathing, Chase…): the one asked for, else the last colour used.
      return sanitizeLightSetting({
        action: 'effect',
        effect: args.effect ?? 'rainbow',
        color: args.color ?? last?.color,
        device,
        at: now,
      });
    case 'color':
      return sanitizeLightSetting({
        action: 'color',
        color: args.color,
        brightness:
          typeof args.brightness === 'number' ? args.brightness : (last?.brightness ?? 100),
        device,
        at: now,
      });
    case 'brightness':
    case 'on':
      // A brightness change keeps the colour; plain "on" goes back to the remembered colour.
      if (typeof args.brightness === 'number' || last?.action === 'color')
        return sanitizeLightSetting({
          action: 'color',
          color: last?.action === 'color' ? last.color : '#ffffff',
          brightness:
            typeof args.brightness === 'number' ? args.brightness : (last?.brightness ?? 100),
          device,
          at: now,
        });
      return null;
    default:
      return null;
  }
}

/** The pc_lights command that puts a remembered setting back. */
export function commandFor(s: LightSetting): Record<string, unknown> {
  if (s.action === 'off') return { action: 'off', device: s.device ?? '' };
  if (s.action === 'effect')
    return {
      action: 'effect',
      effect: s.effect,
      device: s.device ?? '',
      ...(s.color ? { color: s.color } : {}),
    };
  return { action: 'color', color: s.color, brightness: s.brightness, device: s.device ?? '' };
}

/** In plain words ("Purple at 60%", "Rainbow", "Off"). */
export function describeLightSetting(s: LightSetting | null): string {
  if (!s) return 'Nothing yet';
  const where = s.device ? ` (${s.device})` : '';
  if (s.action === 'off') return `Off${where}`;
  if (s.action === 'effect') return `${s.effect ?? 'Effect'}${where}`;
  const name = Object.entries(NAMED).find(([, hex]) => `#${hex}` === s.color)?.[0];
  return `${name ? name[0]?.toUpperCase() + name.slice(1) : s.color} at ${s.brightness ?? 100}%${where}`;
}

/** Other lighting software that takes the lights back. Only ASUS's lighting parts can be paused
 *  by Alton (never its fan control or the main Armoury Crate service); the rest: close them. */
export const RIVAL_LIGHTING: Array<{ name: string; processes: string[]; pausable?: boolean }> = [
  { name: 'ASUS Aura lighting service', processes: ['lightingservice.exe'], pausable: true },
  { name: 'ASUS ambient lighting', processes: ['aacambientlighting.exe'], pausable: true },
  { name: 'Corsair iCUE', processes: ['icue.exe'] },
  { name: 'SignalRGB', processes: ['signalrgb.exe'] },
  { name: 'MSI Mystic Light', processes: ['mysticlight.exe', 'ledkeeper2.exe'] },
  { name: 'Razer Chroma', processes: ['razerchromasdkserver.exe', 'rzchromasdkservice.exe'] },
];

/** Rival lighting apps among running process names (any case). */
export function findRivals(processNames: Iterable<string>): typeof RIVAL_LIGHTING {
  const running = new Set([...processNames].map((n) => n.trim().toLowerCase()));
  return RIVAL_LIGHTING.filter((r) => r.processes.some((p) => running.has(p)));
}

/** Process names from `tasklist /fo csv /nh`. */
export function tasklistNames(out: string): string[] {
  return out
    .split(/\r?\n/)
    .map((l) => /^"([^"]+)"/.exec(l)?.[1] ?? '')
    .filter(Boolean);
}

export type ServiceState = 'running' | 'stopped' | 'missing';
export type StartMode = 'auto' | 'manual' | 'disabled' | 'unknown';

/** `sc query <name>` → running / stopped / missing. */
export function parseScQuery(out: string): ServiceState {
  if (/1060|does not exist/i.test(out)) return 'missing';
  const m = /STATE\s*:\s*\d+\s+(\w+)/i.exec(out);
  if (!m) return 'missing';
  return /^RUNNING|START_PENDING$/i.test(m[1] ?? '') ? 'running' : 'stopped';
}

/** `sc qc <name>` → how it starts. */
export function parseScQc(out: string): StartMode {
  const m = /START_TYPE\s*:\s*\d+\s+(\w+)/i.exec(out);
  const t = (m?.[1] ?? '').toUpperCase();
  if (t === 'AUTO_START') return 'auto';
  if (t === 'DEMAND_START') return 'manual';
  if (t === 'DISABLED') return 'disabled';
  return 'unknown';
}

/** Set-Service's name for a start mode (what to put back). */
export const startupTypeFor = (m: StartMode): 'Automatic' | 'Manual' | 'Disabled' =>
  m === 'manual' ? 'Manual' : m === 'disabled' ? 'Disabled' : 'Automatic';

export interface PriorityStatus {
  /** Alton has priority (as set by the user). */
  on: boolean;
  asusService: ServiceState;
  asusStart: StartMode;
  ambientRunning: boolean;
  /** Other lighting apps running (names), not counting ASUS's two pausable ones. */
  others: string[];
}

export interface LightsStatus {
  /** OpenRGB's SDK server answered. */
  connected: boolean;
  error?: string;
  devices: Array<{
    name: string;
    type: string;
    leds: number;
    modes: string[];
    active: string;
    unsized: boolean;
    /** Each zone with its LED count and the range OpenRGB allows (0 = not set yet). */
    zones: Array<{ name: string; leds: number; min: number; max: number }>;
  }>;
  last: LightSetting | null;
  priority: PriorityStatus;
}

/** A Lights tab action's outcome. */
export interface LightsResult {
  ok: boolean;
  message: string;
  /** Extra advice (another lighting app running, zones without LEDs). */
  note?: string;
}

/** A pc_lights tool result → ok / message / note. */
export function lightsResult(r: unknown): LightsResult {
  const o = r && typeof r === 'object' ? (r as Record<string, unknown>) : {};
  if (typeof o.error === 'string') return { ok: false, message: o.error };
  const note = [o.how, o.partly, o.notColoured, o.note]
    .filter((x): x is string => typeof x === 'string')
    .join(' ');
  const said = typeof o.result === 'string' ? o.result : 'Done.';
  // Read back from OpenRGB and it didn't take: say so, not "done".
  if (typeof o.notTaken === 'string')
    return { ok: false, message: o.notTaken, note: `Asked for: ${said}${note ? ` ${note}` : ''}` };
  return { ok: true, message: said, ...(note ? { note } : {}) };
}

/** Whether the devices still show the remembered lighting (by their active effect). */
export function stillApplied(
  s: LightSetting,
  devices: Array<{ name: string; type: string; active: string; modes: string[] }>,
): boolean {
  const want = (s.effect ?? '').toLowerCase();
  return devices.every((d) => {
    const a = d.active.toLowerCase();
    if (s.action === 'off') return a === 'off' || !d.modes.some((m) => m.toLowerCase() === 'off');
    if (s.action === 'effect') return a.includes(want) || want.includes(a);
    return a === 'direct' || a === 'static' || a === 'custom';
  });
}

/** Saved LED counts for light headers ("device|zone" → count), re-applied if OpenRGB forgets. */
export type ZoneSizes = Record<string, number>;
export const zoneKey = (device: string, zone: string): string => `${device}|${zone}`;

/** Stored zone sizes, checked (whole numbers 1–300, at most 32 entries). */
export function sanitizeZoneSizes(raw: unknown): ZoneSizes {
  const out: ZoneSizes = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 32))
    if (
      /^[^|]{1,80}\|[^|]{1,80}$/.test(k) &&
      typeof v === 'number' &&
      Number.isInteger(v) &&
      v >= 1 &&
      v <= 300
    )
      out[k] = v;
  return out;
}

/** Counting a light header's LEDs (they light one by one; the user says when the last one is on). */
export interface CountState {
  running: boolean;
  /** Lighting one more LED every step (false once stopped, to adjust and save). */
  auto: boolean;
  /** LEDs lit now. */
  n: number;
  max: number;
  device: string;
  zone: string;
}

export type CountAction = 'start' | 'state' | 'stop' | 'set' | 'save' | 'cancel';

export interface CountResult {
  ok: boolean;
  message: string;
  state: CountState;
}

/** The key a header's LED count was saved under before OpenRGB 1.0 renamed ASUS headers from
 *  "Aura Addressable N" to "Addressable RGB Header N" (the same key back for anything else). */
export const oldZoneKey = (key: string): string =>
  key.replace(/\|Addressable RGB Header (\d+)$/, '|Aura Addressable $1');
