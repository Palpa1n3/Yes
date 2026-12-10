import { describe, expect, it } from 'vitest';
import { PcLights, type OpenRgbClient } from '../../src/main/services/openrgb';

describe('LED counts saved under a header’s old name', () => {
  const run = async (leds: number, sizes: Record<string, number>) => {
    const resized: number[] = [];
    let now = leds;
    const lights = new PcLights({
      client: () =>
        ({
          connect: async () => undefined,
          close: () => undefined,
          resizeZone: (_d: number, _z: number, n: number) => {
            resized.push(n);
            now = n;
          },
          devices: async () => [
            {
              index: 0,
              name: 'Board',
              zones: [{ name: 'Addressable RGB Header 1', leds: now, min: 0, max: 500 }],
            },
          ],
        }) as unknown as OpenRgbClient,
    });
    await lights.applyZoneSizes(sizes);
    return resized;
  };

  it('are put back, but never take LEDs away', async () => {
    const old = { 'Board|Aura Addressable 1': 8 };
    expect(await run(0, old)).toEqual([8]);
    expect(await run(20, old)).toEqual([]);
    expect(await run(20, { ...old, 'Board|Addressable RGB Header 1': 12 })).toEqual([12]);
  });
});
