/** One shared frame clock for the decorative animations, at most 30 a second. Each canvas asking
 *  for every screen refresh kept a fast monitor (190 Hz and more) redrawing the whole window and
 *  used a good part of the processor while nothing was happening. Used like
 *  requestAnimationFrame; every animation then repaints on the same frame. */
export const AMBIENT_FPS = 30;

let queue = new Map<number, FrameRequestCallback>();
let ids = 0;
let waiting = false;
let last = 0;

function run(now: number): void {
  waiting = false;
  last = now;
  const due = queue;
  queue = new Map();
  due.forEach((draw) => draw(now));
}

function arm(): void {
  waiting = true;
  // A little early, so the next screen refresh lands close to the tick.
  const wait = Math.max(0, last + 1000 / AMBIENT_FPS - performance.now() - 4);
  setTimeout(() => requestAnimationFrame(run), wait);
}

export function nextFrame(draw: FrameRequestCallback): number {
  queue.set(++ids, draw);
  if (!waiting) arm();
  return ids;
}

export function cancelFrame(id: number): void {
  queue.delete(id);
}
