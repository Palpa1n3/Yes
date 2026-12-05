/** Backup: everything on this phone (except the Claude key) to a file, and back. */
import { app } from './app';
import { $, el, toast } from './dom';
import { isApp, shareFile } from './native';
import { DEFAULTS, S, type State, setState } from './state';
/* ── Backup: everything on this phone (except the Claude key) to a file, and back ── */
export function backup(): void {
  const data = JSON.stringify({ app: 'alton-phone', v: 1, at: Date.now(), state: S });
  if (isApp) {
    // The app can't download: hand the file to the share sheet (Drive, My Files…).
    const name = `alton-backup-${new Date().toISOString().slice(0, 10)}.json`;
    void shareFile(name, data, 'Alton backup').then((ok) => {
      if (!ok) return toast('Couldn’t save the backup.');
      S.lastBackup = Date.now();
      app.save();
      renderBackupNudge();
      toast('Pick where to keep it (Drive or My Files). Your Claude key isn’t in it.');
    });
    return;
  }
  const file = new File([data], `alton-backup-${new Date().toISOString().slice(0, 10)}.json`, {
    type: 'application/json',
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  S.lastBackup = Date.now();
  app.save();
  renderBackupNudge();
  toast('Backup saved to Downloads. Your Claude key isn’t in it.');
}

export async function restore(f: File): Promise<void> {
  try {
    const raw = JSON.parse(await f.text()) as { app?: string; state?: Partial<State> };
    if (raw.app !== 'alton-phone' || !raw.state || typeof raw.state !== 'object')
      return toast('That isn’t an Alton backup file.');
    const st = raw.state;
    const n = Array.isArray(st.chats) ? st.chats.length : 0;
    if (!confirm(`Restore this backup (${n} chats)? It replaces what's on this phone now.`)) return;
    setState({ ...DEFAULTS, ...st });
    app.save();
    app.setChatId(S.chats[0]?.id ?? null);
    app.renderSettings();
    app.renderMsgs();
    toast('Restored.');
  } catch {
    toast('Couldn’t read that file.');
  }
}

/** Once a week (when there's something worth keeping), a nudge to save a backup. */
export function renderBackupNudge(): void {
  const box = $('backupNudge');
  const week = 7 * 86_400_000;
  const worth = S.chats.length + S.shifts.length + S.people.length + S.memories.length >= 3;
  const due =
    worth && Date.now() - S.lastBackup > week && Date.now() - S.backupSnooze > 3 * 86_400_000;
  box.hidden = !due;
  box.textContent = '';
  if (!due) return;
  box.appendChild(
    el(
      'span',
      undefined,
      S.lastBackup ? 'It’s been a week since your last backup.' : 'You haven’t saved a backup yet.',
    ),
  );
  const go = el('button', 'btn acc', 'Save one');
  go.onclick = backup;
  const later = el('button', 'btn', 'Later');
  later.onclick = () => {
    S.backupSnooze = Date.now();
    app.save();
    renderBackupNudge();
  };
  box.append(go, later);
}
