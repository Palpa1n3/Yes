import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pauseAfter } from '@shared/voice';
import { FishSpeaker } from '@renderer/voice/fishSpeech';
import { installArcMock } from './arcMock';

describe('natural pauses between spoken parts', () => {
  it('fits the pause to how the part ends, longer when speaking slower', () => {
    expect(pauseAfter('That is done.')).toBe(220);
    expect(pauseAfter('Shall I open it?')).toBe(320);
    expect(pauseAfter('Here is the plan:')).toBe(280);
    expect(pauseAfter('Brilliant!')).toBe(240);
    expect(pauseAfter('Well…')).toBe(450);
    expect(pauseAfter('And then, after that,')).toBe(120);
    expect(pauseAfter('"Done."')).toBe(220);
    expect(pauseAfter('That is done.', 0.91)).toBe(242);
  });
});

/** Just enough Web Audio for FishSpeaker: each clip "plays" for 100 ms. */
class FakeAudioContext {
  state = 'running';
  destination = {};
  started: string[] = [];
  createAnalyser() {
    return { fftSize: 0, connect: () => undefined, getByteTimeDomainData: () => undefined };
  }
  createGain() {
    return { gain: { value: 1 }, connect: () => undefined };
  }
  decodeAudioData(buf: ArrayBuffer) {
    return Promise.resolve({ label: new TextDecoder().decode(buf) });
  }
  createBufferSource() {
    const src = {
      buffer: null as null | { label: string },
      onended: null as null | (() => void),
      connect: () => undefined,
      start: () => {
        this.started.push(src.buffer?.label ?? '?');
        setTimeout(() => src.onended?.(), 100);
      },
      stop: () => setTimeout(() => src.onended?.(), 0),
    };
    return src;
  }
  resume() {
    return Promise.resolve();
  }
}

describe('playing a reply in the Fish Audio voice', () => {
  let ctx: FakeAudioContext;
  beforeEach(() => {
    installArcMock();
    vi.useFakeTimers();
    ctx = new FakeAudioContext();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return ctx;
    });
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const speaker = () =>
    new FishSpeaker(
      { onLevel: () => undefined, onIdle: () => undefined, onError: () => undefined },
      (text) => Promise.resolve(new TextEncoder().encode(text)),
    );

  it('leaves a natural gap between parts', async () => {
    const s = speaker();
    s.speak(
      `${'First part of the answer, which is long enough to be split up here. '.repeat(2)}Is that right?`,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(ctx.started).toHaveLength(1);
    // Clip ends at 100 ms; the next starts only after the pause (220 ms after a full stop).
    await vi.advanceTimersByTimeAsync(150);
    expect(ctx.started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(ctx.started).toHaveLength(2);
  });

  it('a cancelled clip finishing late never takes the next reply’s first part', async () => {
    const s = speaker();
    s.speak('Old reply here.');
    await vi.advanceTimersByTimeAsync(0);
    s.cancel();
    const reply = `${'The new reply starts with a first part that is quite long indeed. '.repeat(2)}And this is the second part of the new reply, which is long enough.`;
    s.speak(reply);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ctx.started[0]).toBe('Old reply here.');
    // Every part of the new reply was spoken, in order: none was lost to the old clip.
    expect(ctx.started.slice(1).join(' ')).toBe(reply.trim());
  });
});
