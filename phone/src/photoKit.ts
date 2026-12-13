/** Shared pieces of the two photo screens: the full-screen panel, previews loaded as they come
 *  into view, the permission step and the scan with its progress bar. */
import type { PhotoItem } from '@shared/photos';
import { el, toast } from './dom';
import { Photos } from './photoNative';

const CSS = `
.photo-screen{position:fixed;inset:0;z-index:29;background:var(--bg,#050a10);overflow-y:auto;
  padding:calc(env(safe-area-inset-top,0px) + 12px) 14px calc(env(safe-area-inset-bottom,0px) + 90px)}
.photo-top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.photo-top h2{flex:1;margin:0;font-size:18px}
.photo-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
.photo-cell{position:relative;aspect-ratio:1;border-radius:8px;overflow:hidden;
  background:rgba(255,255,255,.07);border:2px solid transparent}
.photo-cell img{width:100%;height:100%;object-fit:cover}
.photo-cell.on{border-color:#f87171}
.photo-cell .tag{position:absolute;left:0;right:0;bottom:0;font-size:10px;padding:2px 4px;
  background:rgba(0,0,0,.65);color:#fff;text-align:left}
.photo-cell input{position:absolute;top:5px;right:5px;width:20px;height:20px}
.photo-bar{height:8px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden;margin:8px 0}
.photo-bar div{height:100%;width:0;background:#38bdf8}
.photo-swipe{display:flex;flex-direction:column;align-items:center;gap:10px}
.photo-swipe img{max-width:100%;max-height:52vh;border-radius:12px;touch-action:none;user-select:none}
.photo-full{width:100%;border-radius:12px}
.photo-acts{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.photo-acts .btn{flex:1;min-width:120px}
`;

export function button(text: string, cls: string, tap: () => void): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = tap;
  return b;
}

/** A full-screen panel with a title and a Close button. Returns the body to fill. */
export function screen(
  title: string,
  onClose: () => void,
): { body: HTMLElement; root: HTMLElement } {
  if (!document.getElementById('photoCss')) {
    const style = el('style');
    style.id = 'photoCss';
    style.textContent = CSS;
    document.head.append(style);
  }
  const root = el('div', 'photo-screen');
  const top = el('div', 'photo-top');
  top.append(
    el('h2', undefined, title),
    button('Close', 'btn', () => {
      root.remove();
      onClose();
    }),
  );
  const body = el('div');
  root.append(top, body);
  document.body.append(root);
  return { body, root };
}

/* ── Previews: only the ones on screen, a few at a time ── */
const previews = new Map<string, string>();
const queue: Array<() => Promise<void>> = [];
let running = 0;

function pump(): void {
  while (running < 4 && queue.length) {
    const job = queue.shift() as () => Promise<void>;
    running++;
    void job().finally(() => {
      running--;
      pump();
    });
  }
}

export async function preview(item: PhotoItem, px = 200): Promise<string> {
  const key = `${item.id}:${px}`;
  const known = previews.get(key);
  if (known) return known;
  const { url } = await Photos.thumbnail({ id: item.id, video: item.video, px });
  if (previews.size > 600) previews.clear();
  previews.set(key, url);
  return url;
}

let observer: IntersectionObserver | null = null;
const watcher = (): IntersectionObserver =>
  (observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      observer?.unobserve(e.target);
      const load = (e.target as HTMLElement & { load?: () => Promise<void> }).load;
      if (load) queue.push(load);
    }
    pump();
  }));

/** One picture in a grid, with a tick box. */
export function cell(
  item: PhotoItem,
  on: boolean,
  tag: string,
  change: (on: boolean) => void,
): HTMLElement {
  const box = el('label', `photo-cell${on ? ' on' : ''}`) as HTMLElement & {
    load?: () => Promise<void>;
  };
  const img = el('img');
  img.alt = item.video ? 'Video' : 'Picture';
  const tick = el('input');
  tick.type = 'checkbox';
  tick.checked = on;
  tick.onchange = () => {
    box.classList.toggle('on', tick.checked);
    change(tick.checked);
  };
  box.append(img, tick);
  if (tag) box.append(el('span', 'tag', tag));
  box.load = async () => {
    try {
      img.src = await preview(item);
    } catch {
      img.alt = 'No preview';
    }
  };
  watcher().observe(box);
  return box;
}

/** True once the app may read photos; otherwise draws the button that asks. */
export async function ensureAccess(box: HTMLElement, then: () => void): Promise<boolean> {
  let access;
  try {
    access = await Photos.access();
  } catch {
    box.append(el('p', 'muted', 'Update the Android app to use the photo tools.'));
    return false;
  }
  if (!access.supported) {
    box.append(el('p', 'muted', 'The photo tools need Android 11 or newer.'));
    return false;
  }
  if (access.all) return true;
  box.append(
    el(
      'p',
      'muted',
      access.partial
        ? 'Android only lets Alton see the photos you picked. To find everything, allow all photos and videos (Android Settings › Apps › Alton › Permissions).'
        : 'Alton needs permission to look at your photos and videos. They are only looked at on this phone.',
    ),
    button('Allow access', 'btn acc full', () => {
      void Photos.askAccess().then((a) => {
        if (!a.all) toast('Allow all photos and videos in Android’s settings for Alton.');
        then();
      });
    }),
  );
  return false;
}

/** Scan with a progress bar and a Stop button, drawn into the box while it runs. */
export async function scanWithProgress(
  box: HTMLElement,
  opts: { withTrashed?: boolean; sizes?: number[] },
): Promise<{ items: PhotoItem[]; cancelled: boolean; kept: string[] }> {
  const note = el('p', 'muted', 'Looking through your photos and videos…');
  const bar = el('div', 'photo-bar');
  const fill = el('div');
  bar.append(fill);
  const stop = button('Stop', 'btn full', () => void Photos.cancelScan());
  box.append(note, bar, stop);
  const listener = await Photos.addListener('photoScan', (p) => {
    fill.style.width = `${Math.round((p.done / Math.max(1, p.total)) * 100)}%`;
    note.textContent = `Checked ${p.done} of ${p.total}`;
  });
  try {
    return await Photos.scan(opts);
  } finally {
    void listener.remove();
    note.remove();
    bar.remove();
    stop.remove();
  }
}
