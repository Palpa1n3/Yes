/** Small page helpers every phone screen uses. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
export function toast(t: string): void {
  const x = $('toast');
  x.textContent = t;
  x.style.display = 'block';
  clearTimeout((toast as unknown as { t?: number }).t);
  (toast as unknown as { t?: number }).t = window.setTimeout(
    () => (x.style.display = 'none'),
    2600,
  );
}
export const uid = (): string =>
  `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const android = /android/i.test(navigator.userAgent);
export const cleanTitle = (t: string): string => t.replace(/[*_`#]+/g, '').trim() || 'Chat';
