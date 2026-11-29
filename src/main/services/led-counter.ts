/** "Count my LEDs": the fans and strips on a motherboard's light headers can't report how many
 *  LEDs they have (the data only goes one way), so Alton lights them one at a time and the user
 *  says when the last one came on. During a count the header is set to its maximum size and
 *  every other light on the board is dark; afterwards the count is saved (or, on cancel, the
 *  header's old size comes back) and the user's lighting is put back. */
import type { CountState, Rgb } from '@shared/lights';
import { OpenRgbClient, type Controller } from './openrgb';

const LIT: Rgb = { r: 0, g: 200, b: 60 };
/** The newest LED stands out, so the end of the run is easy to see. */
const TIP: Rgb = { r: 255, g: 255, b: 255 };
const OFF: Rgb = { r: 0, g: 0, b: 0 };
export const STEP_MS = 450;

export class LedCounter {
  private c: OpenRgbClient | null = null;
  private dev: Controller | null = null;
  private zoneIndex = -1;
  private oldSize = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private s: CountState = { running: false, auto: false, n: 0, max: 0, device: '', zone: '' };

  constructor(
    private readonly d: {
      client?: () => OpenRgbClient;
      stepMs?: number;
    } = {},
  ) {}

  state(): CountState {
    return { ...this.s };
  }

  get running(): boolean {
    return this.s.running;
  }

  /** Start counting a header: set it to its maximum and light LEDs one by one. */
  async start(device: string, zone: string): Promise<string> {
    if (this.s.running) await this.finish(false);
    const c = this.d.client?.() ?? new OpenRgbClient();
    await c.connect();
    const all = await c.devices();
    const dev = all.find((x) => x.name === device);
    const z = dev?.zones.findIndex((x) => x.name === zone) ?? -1;
    const info = dev?.zones[z];
    if (!dev || !info) {
      c.close();
      throw new Error(`OpenRGB has no light header called “${zone}”.`);
    }
    if (info.max <= info.min) {
      c.close();
      throw new Error(`${zone} has a fixed number of LEDs (${info.leds}): nothing to count.`);
    }
    this.c = c;
    this.zoneIndex = z;
    this.oldSize = info.leds;
    c.resizeZone(dev.index, z, info.max);
    await new Promise((r) => setTimeout(r, 300));
    this.dev = (await c.devices()).find((x) => x.index === dev.index) ?? dev;
    this.s = { running: true, auto: true, n: 0, max: info.max, device, zone };
    this.show();
    this.timer = setInterval(() => {
      if (!this.s.auto) return;
      if (this.s.n >= this.s.max) {
        this.s.auto = false;
        return;
      }
      this.s.n += 1;
      this.show();
    }, this.d.stepMs ?? STEP_MS);
    (this.timer as { unref?: () => void }).unref?.();
    return `Counting ${zone}: LEDs light up one by one. Press Stop when the last one on your fans or strip comes on.`;
  }

  /** Stop the run (then adjust with set, and save or cancel). */
  stop(): CountState {
    this.s.auto = false;
    return this.state();
  }

  /** Light exactly n LEDs (to adjust after stopping a little late or early). */
  set(n: number): CountState {
    if (!this.s.running) return this.state();
    this.s.auto = false;
    this.s.n = Math.max(0, Math.min(this.s.max, Math.round(n)));
    this.show();
    return this.state();
  }

  /** End the count: save n as the header's LED count, or put its old size back. Returns the
   *  saved count (null when cancelled). The caller puts the user's lighting back. */
  async finish(save: boolean): Promise<number | null> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const c = this.c;
    const dev = this.dev;
    const n = this.s.n;
    this.s = { ...this.s, running: false, auto: false };
    this.c = null;
    this.dev = null;
    if (!c || !dev) return null;
    try {
      c.resizeZone(dev.index, this.zoneIndex, save && n > 0 ? n : this.oldSize);
      await new Promise((r) => setTimeout(r, 250));
    } finally {
      c.close();
    }
    return save && n > 0 ? n : null;
  }

  /** Light the first n LEDs of the header being counted; everything else dark. */
  private show(): void {
    const dev = this.dev;
    if (!this.c || !dev) return;
    const offset = dev.zones.slice(0, this.zoneIndex).reduce((t, z) => t + z.leds, 0);
    const total = dev.zones.reduce((t, z) => t + z.leds, 0);
    const colors: Rgb[] = Array.from({ length: total }, () => OFF);
    for (let i = 0; i < this.s.n; i++) colors[offset + i] = i === this.s.n - 1 ? TIP : LIT;
    this.c.setAllLeds(dev.index, colors);
  }
}
