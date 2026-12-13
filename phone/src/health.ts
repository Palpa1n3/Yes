/** Phone health check (Android app). */
import { app } from './app';
import { $, el } from './dom';
import { Native, isApp } from './native';
import { openCleanup } from './photoClean';
import { openPrivate } from './photoPrivate';
import { healthReport } from '@shared/diagnostics';
/* ── Phone health check (Android app) ── */
export async function runHealth(): Promise<void> {
  const box = $('healthOut');
  box.textContent = 'Checking…';
  try {
    const r = healthReport(await Native.diagnostics());
    box.textContent = '';
    if (r.issues.length) {
      box.appendChild(el('h3', 'sub', `Worth fixing (${r.issues.length})`));
      for (const i of r.issues) {
        const row = el('div', 'li');
        row.style.flexDirection = 'column';
        row.style.alignItems = 'stretch';
        row.appendChild(el('b', undefined, `⚠️ ${i.what}`));
        row.appendChild(el('small', 'muted', i.fix));
        box.appendChild(row);
      }
    } else box.appendChild(el('p', undefined, '✓ Nothing obviously wrong.'));
    box.appendChild(el('h3', 'sub', 'Readings'));
    for (const l of r.lines) box.appendChild(el('div', 'muted small', l));
  } catch (e) {
    box.textContent = `Couldn’t check: ${(e as Error).message}`;
  }
}
export function wireHealth(): void {
  $('healthGrp').hidden = !isApp;
  if (!isApp) return;
  // Photo tools: their own screens, separate from chat.
  $('privPhotos').hidden = false;
  $('cleanOpen').onclick = () => openCleanup();
  $('privOpen').onclick = () => openPrivate();
  $('healthRun').onclick = () => void runHealth();
  $('healthAsk').onclick = () => {
    app.setView('chat');
    app.newChat(false);
    app.send(
      'Check my phone and tell me what’s slowing it down (my keyboard sometimes takes ages to pop up).',
    );
  };
}
