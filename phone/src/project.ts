/** Update the Alton project from the phone (the PC unpacks, commits and pushes). */
import { app } from './app';
import { $, toast } from './dom';
import { pcApi, pcUpload } from './pc';
/* ── Update the Alton project from the phone (the PC unpacks, commits and pushes) ── */
export async function projectState(): Promise<void> {
  const c = app.conn();
  if (!c) return;
  try {
    const st = await pcApi<{ ready: boolean; dir: string }>(c, 'GET', '/api/project');
    $('projState').textContent = st.ready
      ? `Project folder on the PC: ${st.dir}. Pick the Alton zip and tap Update and push.`
      : 'First, on the PC: Settings › Privacy & safety › Phone companion › “Alton project folder”: paste the folder you push Alton from.';
  } catch (e) {
    $('projState').textContent = (e as Error).message;
  }
}
export function wireProject(): void {
  $('projGo').onclick = async () => {
    const c = app.conn();
    const f = $<HTMLInputElement>('projFile').files?.[0];
    if (!c) return toast('Connect to your PC first.');
    if (!f || !/\.zip$/i.test(f.name)) return toast('Pick the Alton .zip first.');
    const log = $('projLog');
    const btn = $<HTMLButtonElement>('projGo');
    btn.disabled = true;
    log.textContent = `Sending ${f.name} to the PC…`;
    try {
      const saved = await pcUpload(c, f);
      log.textContent = 'Unpacking, committing and pushing on the PC… (up to a minute)';
      const r = await pcApi<{ ok: boolean; log: string }>(
        c,
        'POST',
        '/api/project/update',
        {
          file: saved,
          message: $<HTMLInputElement>('projMsg').value.trim() || `Alton update (${f.name})`,
        },
        300_000,
      );
      log.textContent = `${r.ok ? '✅ Done' : '⚠️ Didn’t finish'}\n${r.log}`;
      if (r.ok) toast('Pushed! The new version builds on GitHub now.');
    } catch (e) {
      log.textContent = `⚠️ ${(e as Error).message}`;
    } finally {
      btn.disabled = false;
    }
  };
}
