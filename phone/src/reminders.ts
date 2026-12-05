/** Reminders: listed here, and pinged by the app if it’s open at the time. */
import { app } from './app';
import { $, el, toast } from './dom';
import { S } from './state';
/* ── Reminders: listed here, and pinged by the app if it's open at the time ── */
export const pinged = new Set<number>();
export function scheduleReminderPings(): void {
  // In the Android app they also become real notifications that work with the app closed.
  void app.scheduleWatch();
  for (const r of S.reminders) {
    const ms = r.at - Date.now();
    if (ms <= 0 || ms > 6 * 3600_000 || pinged.has(r.at)) continue;
    pinged.add(r.at);
    setTimeout(() => {
      toast(`⏰ ${r.what}`);
      if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
      if ('Notification' in window && Notification.permission === 'granted')
        void navigator.serviceWorker?.ready
          .then((reg) =>
            reg.showNotification(`Alton · ${r.what}`, { body: 'Reminder', tag: `r${r.at}` }),
          )
          .catch(() => new Notification(`Alton · ${r.what}`));
    }, ms);
  }
}
export function renderReminders(): void {
  S.reminders = S.reminders.filter((r) => r.at > Date.now() - 3600_000);
  const box = $('reminderList');
  box.textContent = '';
  for (const r of S.reminders) {
    const row = el('div', 'li');
    const t = el(
      'span',
      undefined,
      `${new Date(r.at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${r.what}`,
    );
    t.style.flex = '1';
    const x = el('button', 'x', '✕');
    x.setAttribute('aria-label', 'Remove from this list');
    x.onclick = () => {
      S.reminders = S.reminders.filter((y) => y !== r);
      app.save();
      renderReminders();
    };
    row.append(t, x);
    box.appendChild(row);
  }
  if (!S.reminders.length)
    box.appendChild(
      el(
        'p',
        'muted',
        'None yet. Say “remind me to … at …”. They go into your phone’s Calendar so they buzz.',
      ),
    );
}
