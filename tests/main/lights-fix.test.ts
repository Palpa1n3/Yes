import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { lightsResult } from '@shared/lights';
import { OpenRgbClient, PcLights, packet } from '../../src/main/services/openrgb';

const u16 = (n: number): Buffer => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n, 0);
  return b;
};
const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
};
const i32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeInt32LE(n, 0);
  return b;
};
const str = (s: string): Buffer => Buffer.concat([u16(s.length + 1), Buffer.from(`${s}\0`)]);
const rgb = (c: { r: number; g: number; b: number }): Buffer => Buffer.from([c.r, c.g, c.b, 0]);
type Rgb = { r: number; g: number; b: number };

/** The owner's board as OpenRGB showed it (29 Nov 2026): 2 board LEDs, three addressable
 *  headers with no LED count, and Static/Breathing stored with a black colour. */
function board() {
  return {
    active: 1, // Off
    modes: [
      { name: 'Direct', colors: [] as Rgb[] },
      { name: 'Off', colors: [] as Rgb[] },
      { name: 'Static', colors: [{ r: 0, g: 0, b: 0 }] },
      { name: 'Breathing', colors: [{ r: 0, g: 0, b: 0 }] },
      { name: 'Rainbow', colors: [] as Rgb[] },
    ],
    zones: [
      { name: 'Aura Mainboard', min: 2, max: 2, leds: 2 },
      { name: 'Aura Addressable 1', min: 0, max: 120, leds: 0 },
      { name: 'Aura Addressable 2', min: 0, max: 120, leds: 0 },
      { name: 'Aura Addressable 3', min: 0, max: 120, leds: 0 },
    ],
    colors: [] as Rgb[],
  };
}
type Board = ReturnType<typeof board>;
const total = (b: Board): number => b.zones.reduce((n, z) => n + z.leds, 0);

function describeBoard(b: Board): Buffer {
  const mode = (m: Board['modes'][number], i: number): Buffer =>
    Buffer.concat([
      str(m.name),
      i32(i),
      ...[
        0,
        0,
        0,
        0,
        100,
        m.colors.length,
        m.colors.length,
        0,
        100,
        0,
        m.colors.length ? 2 : 0,
      ].map(u32),
      u16(m.colors.length),
      ...m.colors.map(rgb),
    ]);
  const n = total(b);
  while (b.colors.length < n) b.colors.push({ r: 0, g: 0, b: 0 });
  b.colors.length = n;
  const body = Buffer.concat([
    i32(0),
    str('ASUS TUF GAMING B850-PLUS WIFI'),
    str('ASUS'),
    str('ASUS Aura USB Mainboard Device'),
    str('1.0'),
    str(''),
    str('HID'),
    u16(b.modes.length),
    i32(b.active),
    ...b.modes.map(mode),
    u16(b.zones.length),
    ...b.zones.map((z) =>
      Buffer.concat([str(z.name), i32(1), u32(z.min), u32(z.max), u32(z.leds), u16(0)]),
    ),
    u16(n),
    ...Array.from({ length: n }, (_, i) => Buffer.concat([str(`LED ${i}`), u32(i)])),
    u16(n),
    ...b.colors.map(rgb),
  ]);
  return Buffer.concat([u32(body.length + 4), body]);
}

let server: Server | null = null;
afterEach(() => {
  server?.close();
  server = null;
});

/** A fake OpenRGB holding the board's state; `ignore` plays another app keeping control. */
async function fake(opts: { ignore?: boolean } = {}) {
  const b = board();
  server = createServer((s) => {
    let buf = Buffer.alloc(0);
    s.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 16) {
        const id = buf.readUInt32LE(8);
        const size = buf.readUInt32LE(12);
        if (buf.length < 16 + size) return;
        const data = Buffer.from(buf.subarray(16, 16 + size));
        buf = buf.subarray(16 + size);
        if (id === 0) s.write(packet(0, 0, u32(1)));
        if (id === 40) s.write(packet(40, 0, u32(5)));
        if (id === 1) s.write(packet(1, 0, describeBoard(b)));
        if (opts.ignore) continue;
        if (id === 1000) {
          const z = b.zones[data.readInt32LE(0)];
          const n = data.readInt32LE(4);
          if (z && n >= z.min && n <= z.max) z.leds = n;
        }
        if (id === 1100) b.active = 0; // Direct
        if (id === 1050) {
          const n = data.readUInt16LE(4);
          for (let i = 0; i < n; i++)
            b.colors[i] = { r: data[6 + i * 4]!, g: data[7 + i * 4]!, b: data[8 + i * 4]! };
        }
        if (id === 1101) {
          const m = data.readInt32LE(4);
          b.active = m;
          const mode = b.modes[m];
          if (mode?.colors.length) {
            const at = data.length - mode.colors.length * 4;
            mode.colors = mode.colors.map((_, k) => ({
              r: data[at + k * 4]!,
              g: data[at + k * 4 + 1]!,
              b: data[at + k * 4 + 2]!,
            }));
          }
        }
      }
    });
  });
  await new Promise<void>((r) => server?.listen(0, '127.0.0.1', r));
  const port = (server?.address() as AddressInfo).port;
  return { b, lights: new PcLights({ client: () => new OpenRgbClient(port) }) };
}

describe('Lights fixes (owner’s board, 29 Nov 2026)', () => {
  it('a colour reaches every header through Static mode', async () => {
    const { b, lights } = await fake();
    const r = lightsResult(await lights.tool({ action: 'color', color: 'purple' }));
    expect(r.ok).toBe(true);
    expect(b.modes[b.active]?.name).toBe('Static');
    expect(b.modes[2]?.colors).toEqual([{ r: 0x80, g: 0, b: 0xff }]);
  });

  it('wrong LED counts can’t leave fans dark: colours still use Static (owner’s 1, 1, 3)', async () => {
    const { b, lights } = await fake();
    await lights.applyZoneSizes({
      'ASUS TUF GAMING B850-PLUS WIFI|Aura Addressable 1': 1,
      'ASUS TUF GAMING B850-PLUS WIFI|Aura Addressable 2': 1,
      'ASUS TUF GAMING B850-PLUS WIFI|Aura Addressable 3': 3,
    });
    await lights.tool({ action: 'off' });
    expect(b.modes[b.active]?.name).toBe('Off');
    // Back on after Off: the whole of every fan, not just the counted LEDs.
    const r = lightsResult(await lights.tool({ action: 'color', color: 'blue', brightness: 50 }));
    expect(r.ok).toBe(true);
    expect(b.modes[b.active]?.name).toBe('Static');
    expect(b.modes[2]?.colors).toEqual([{ r: 0, g: 0, b: 128 }]);
  });

  it('“on” after “off” lights everything again', async () => {
    const { b, lights } = await fake();
    await lights.tool({ action: 'color', color: 'purple' });
    await lights.tool({ action: 'off' });
    const r = lightsResult(await lights.tool({ action: 'on' }));
    expect(r.ok).toBe(true);
    expect(b.modes[b.active]?.name).toBe('Static');
    expect(b.modes[2]?.colors).toEqual([{ r: 0x80, g: 0, b: 0xff }]);
  });

  it('a size OpenRGB doesn’t allow is refused, not pretended', async () => {
    const { lights } = await fake();
    const r = await lights.applyZoneSizes({
      'ASUS TUF GAMING B850-PLUS WIFI|Aura Addressable 1': 500,
    });
    expect(r.changed).toEqual([]);
    expect(r.failed[0]).toMatch(/allowed 0–120/);
  });

  it('effects that use a colour get a real one, not the stored black', async () => {
    const { b, lights } = await fake();
    await lights.tool({ action: 'color', color: 'teal' });
    const r = lightsResult(await lights.tool({ action: 'effect', effect: 'breathing' }));
    expect(r.ok).toBe(true);
    expect(b.modes[b.active]?.name).toBe('Breathing');
    expect(b.modes[3]?.colors).toEqual([{ r: 0x00, g: 0xb3, b: 0xa4 }]);
    // An effect with its own colours (Rainbow) is just switched on.
    await lights.tool({ action: 'effect', effect: 'rainbow' });
    expect(b.modes[b.active]?.name).toBe('Rainbow');
  });

  it('off really turns it off, checked by reading back', async () => {
    const { b, lights } = await fake();
    await lights.tool({ action: 'color', color: 'red' });
    const r = lightsResult(await lights.tool({ action: 'off' }));
    expect(r.ok).toBe(true);
    expect(b.modes[b.active]?.name).toBe('Off');
  });

  it('when something else keeps control, it says the change didn’t take (no false “done”)', async () => {
    const { lights } = await fake({ ignore: true });
    const r = lightsResult(await lights.tool({ action: 'color', color: 'green' }));
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(
      /OpenRGB didn’t take the change on ASUS TUF GAMING B850-PLUS WIFI \(shows Off\)/,
    );
    expect(r.note).toMatch(/^Asked for: Set all your PC lights to #00ff00/);
  });
});

describe('effect names', () => {
  it('a device’s own effect name wins (Rainbow is Rainbow, not Spectrum Cycle)', async () => {
    const { modeFor } = await import('../../src/main/services/openrgb');
    const modes = ['Direct', 'Off', 'Static', 'Breathing', 'Spectrum Cycle', 'Rainbow'];
    expect(modeFor(modes, 'Rainbow')).toBe(5);
    expect(modeFor(modes, 'rainbow')).toBe(5);
    expect(modeFor(['Direct', 'Spectrum Cycle'], 'rainbow')).toBe(1); // nearest when absent
    expect(modeFor(modes, 'pulse')).toBe(3);
  });
});

describe('counting a header’s LEDs', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function counterOn() {
    const { b } = await fake();
    const port = (server?.address() as AddressInfo).port;
    const { LedCounter } = await import('../../src/main/services/led-counter');
    return { b, counter: new LedCounter({ client: () => new OpenRgbClient(port), stepMs: 15 }) };
  }
  const lit = (b: Board) => b.colors.map((c) => (c.r || c.g || c.b ? 1 : 0)).join('');

  it('lights the header’s LEDs one by one, only that header, newest in white', async () => {
    const { b, counter } = await counterOn();
    b.zones[1]!.leds = 5; // header 1 already had a (wrong) count
    await counter.start('ASUS TUF GAMING B850-PLUS WIFI', 'Aura Addressable 2');
    expect(b.zones[2]!.leds).toBe(120); // set to its maximum while counting
    await wait(120);
    const st = counter.stop();
    expect(st.n).toBeGreaterThan(2);
    await wait(60);
    expect(counter.state().n).toBe(st.n); // stopped
    counter.set(16);
    await wait(60);
    // The board's 2 LEDs and header 1's 5 stay dark; header 2's first 16 are lit.
    expect(lit(b)).toBe(`${'0'.repeat(2 + 5)}${'1'.repeat(16)}${'0'.repeat(120 - 16)}`);
    expect(b.colors[2 + 5 + 15]).toEqual({ r: 255, g: 255, b: 255 });
    expect(b.colors[2 + 5]).toEqual({ r: 0, g: 200, b: 60 });
    expect(await counter.finish(true)).toBe(16);
    expect(b.zones[2]!.leds).toBe(16);
    expect(counter.running).toBe(false);
  });

  it('cancel puts the header’s old size back', async () => {
    const { b, counter } = await counterOn();
    b.zones[3]!.leds = 3;
    await counter.start('ASUS TUF GAMING B850-PLUS WIFI', 'Aura Addressable 3');
    await wait(50);
    expect(await counter.finish(false)).toBeNull();
    expect(b.zones[3]!.leds).toBe(3);
  });

  it('refuses headers that aren’t there or can’t change', async () => {
    const { counter } = await counterOn();
    await expect(counter.start('ASUS TUF GAMING B850-PLUS WIFI', 'Nope')).rejects.toThrow(
      /no light header called “Nope”/,
    );
    await expect(counter.start('ASUS TUF GAMING B850-PLUS WIFI', 'Aura Mainboard')).rejects.toThrow(
      /fixed number of LEDs \(2\)/,
    );
    expect(counter.running).toBe(false);
  });

  it('stops by itself at the header’s maximum', async () => {
    const { b, counter } = await counterOn();
    b.zones[1]!.max = 6;
    await counter.start('ASUS TUF GAMING B850-PLUS WIFI', 'Aura Addressable 1');
    // Wait for the run to finish (timing varies when the PC is busy).
    for (let i = 0; i < 200 && counter.state().auto; i++) await wait(15);
    expect(counter.state()).toMatchObject({ n: 6, auto: false, running: true });
    await counter.finish(false);
  });
});
