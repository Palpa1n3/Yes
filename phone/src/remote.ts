/** Remote control on the phone: the PC's screen live, tap to click, swipe to scroll, type. */
import { app } from './app';
import { $, el, toast } from './dom';
import { PcError, pcApi, pcInput, pcLive } from './pc';
import { typingDiff } from '@shared/remote-input';
/* ── Remote control: the PC's screen live, tap to click, swipe to scroll, type ── */
export let remoteOn = false;
export let rmZoom = false;
export let rmScreen = 0;
export async function openRemote(): Promise<void> {
  const c = app.conn();
  if (!c) return toast('Connect to your PC first.');
  remoteOn = true;
  $('remote').hidden = false;
  $('rmStatus').textContent = 'Connecting…';
  void loadScreens();
  const img = $<HTMLImageElement>('rmImg');
  let frames = 0;
  let since = performance.now();
  let shown = 0;
  let seq = 0;
  let stop = false;
  // Three requests in flight at once: while one frame travels, the next ones are already asked
  // for (the PC hands each a newer frame than the last, so they don't bring repeats).
  const worker = async (): Promise<void> => {
    while (remoteOn && !stop) {
      const cc = app.conn();
      if (!cc) {
        $('rmStatus').textContent = 'Lost the connection to your PC.';
        return;
      }
      const mine = ++seq;
      try {
        const blob = await pcLive(cc, rmScreen || undefined);
        if (mine < shown || !remoteOn) continue;
        shown = mine;
        const url = URL.createObjectURL(blob);
        const old = img.src;
        img.src = url;
        await img.decode().catch(() => undefined);
        if (old.startsWith('blob:')) URL.revokeObjectURL(old);
        frames++;
        const now = performance.now();
        if (now - since > 2000) {
          $('rmStatus').textContent = `Live · ${Math.round((frames * 1000) / (now - since))} fps`;
          frames = 0;
          since = now;
        }
      } catch (e) {
        $('rmStatus').textContent = (e as Error).message;
        if (e instanceof PcError && e.status === 403) {
          stop = true;
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
/** Screen 1 / Screen 2 buttons when the PC has more than one monitor. */
export async function loadScreens(): Promise<void> {
  const c = app.conn();
  const box = $('rmScreens');
  box.textContent = '';
  if (!c) return;
  try {
    const list = await pcApi<Array<{ id: number; label: string; current: boolean }>>(
      c,
      'GET',
      '/api/screens',
    );
    if (list.length < 2) return;
    for (const s of list) {
      const b = el('button', 'btn', s.label.replace(' (main)', ' ★'));
      b.classList.toggle('acc', rmScreen ? rmScreen === s.id : s.current);
      b.onclick = () => {
        rmScreen = s.id;
        box.querySelectorAll('button').forEach((x) => x.classList.remove('acc'));
        b.classList.add('acc');
      };
      box.appendChild(b);
    }
  } catch {
    /* older PC: one screen */
  }
}
export function closeRemote(): void {
  remoteOn = false;
  $('remote').hidden = true;
  ($('rmType') as HTMLInputElement).blur();
}
/** Inputs go one after another, in order (a backspace must land before the letters after it). */
export let rmQueue: Promise<unknown> = Promise.resolve();
export function rmSend(cmd: Record<string, unknown>): void {
  const c = app.conn();
  if (!c) return;
  rmQueue = rmQueue.then(() => pcInput(c, cmd)).catch((e: Error) => toast(e.message));
}
export function wireRemote(): void {
  const img = $<HTMLImageElement>('rmImg');
  const pos = (e: PointerEvent): { x: number; y: number } => {
    const r = img.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };
  let start: { x: number; y: number; cx: number; cy: number } | null = null;
  let moved = false;
  let long = false;
  let longTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollAcc = 0;
  let lastY = 0;
  let pendingClick: ReturnType<typeof setTimeout> | null = null;
  const ripple = (e: PointerEvent): void => {
    const d = el('i', 'rm-dot');
    const v = $('rmView').getBoundingClientRect();
    d.style.left = `${e.clientX - v.left + $('rmView').scrollLeft}px`;
    d.style.top = `${e.clientY - v.top + $('rmView').scrollTop}px`;
    $('rmView').appendChild(d);
    setTimeout(() => d.remove(), 450);
  };
  img.addEventListener('pointerdown', (e) => {
    const p = pos(e);
    start = { ...p, cx: e.clientX, cy: e.clientY };
    moved = false;
    long = false;
    scrollAcc = 0;
    lastY = e.clientY;
    longTimer = setTimeout(() => {
      long = true;
      if ('vibrate' in navigator) navigator.vibrate(20);
    }, 550);
  });
  img.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!moved && Math.hypot(e.clientX - start.cx, e.clientY - start.cy) > 12) {
      moved = true;
      if (!long && longTimer) clearTimeout(longTimer);
    }
    // One-finger swipe scrolls the PC (unless zoomed in, where it pans the picture).
    if (moved && !long && !rmZoom) {
      scrollAcc += e.clientY - lastY;
      lastY = e.clientY;
      const notches = Math.trunc(scrollAcc / 40);
      if (notches) {
        scrollAcc -= notches * 40;
        rmSend({ type: 'scroll', x: start.x, y: start.y, dy: notches });
      }
    }
  });
  img.addEventListener('pointerup', (e) => {
    if (longTimer) clearTimeout(longTimer);
    if (!start) return;
    const p = pos(e);
    const s = start;
    start = null;
    if (long && moved) return rmSend({ type: 'drag', x: s.x, y: s.y, x2: p.x, y2: p.y });
    if (moved) return;
    ripple(e);
    if (long) return rmSend({ type: 'right', x: s.x, y: s.y });
    // A second tap soon after = double-click.
    if (pendingClick) {
      clearTimeout(pendingClick);
      pendingClick = null;
      return rmSend({ type: 'double', x: s.x, y: s.y });
    }
    pendingClick = setTimeout(() => {
      pendingClick = null;
      rmSend({ type: 'click', x: s.x, y: s.y });
    }, 260);
  });
  img.addEventListener('contextmenu', (e) => e.preventDefault());
  document.querySelectorAll<HTMLButtonElement>('#remote [data-k]').forEach((b) => {
    b.onclick = () => rmSend({ type: 'key', keys: b.dataset.k });
  });
  // Phone keyboards (Samsung, Gboard) build each word up and re-send the whole word as you type
  // ("a", "ad", "add"), and autocorrect swaps words. So the box keeps what you've typed, and only
  // the difference from what the PC already has is sent: backspaces, then the new letters.
  const typer = $<HTMLInputElement>('rmType');
  let sent = '';
  const sync = (): void => {
    const d = typingDiff(sent, typer.value);
    for (let i = 0; i < d.back; i++) rmSend({ type: 'key', keys: 'backspace' });
    if (d.text) rmSend({ type: 'type', text: d.text });
    sent = typer.value;
  };
  let composing = false;
  const reset = (): void => {
    typer.value = '';
    sent = '';
  };
  $('rmKbd').onclick = () => typer.focus();
  typer.addEventListener('compositionstart', () => (composing = true));
  typer.addEventListener('compositionend', () => {
    composing = false;
    sync();
  });
  typer.addEventListener('input', () => {
    sync();
    // Keep the box short (between words) so long typing doesn't slow the comparison.
    if (!composing && typer.value.length > 60 && /\s$/.test(typer.value)) reset();
  });
  typer.addEventListener('beforeinput', (e) => {
    const ie = e as InputEvent;
    if (ie.inputType === 'insertLineBreak') {
      e.preventDefault();
      rmSend({ type: 'key', keys: 'enter' });
      reset();
    } else if (ie.inputType === 'deleteContentBackward' && !typer.value) {
      // Nothing left in the box: delete on the PC directly.
      e.preventDefault();
      rmSend({ type: 'key', keys: 'backspace' });
    }
  });
  typer.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      rmSend({ type: 'key', keys: 'enter' });
      reset();
    } else if (e.key === 'Backspace' && !typer.value) {
      e.preventDefault();
      rmSend({ type: 'key', keys: 'backspace' });
    }
  });
  typer.addEventListener('blur', reset);
  $('rmZoom').onclick = () => {
    rmZoom = !rmZoom;
    $('rmView').classList.toggle('zoom', rmZoom);
    $('rmZoom').textContent = rmZoom ? 'Fit' : 'Zoom';
  };
  $('rmClose').onclick = closeRemote;
  $('remoteBtn').onclick = () => void openRemote();
}
