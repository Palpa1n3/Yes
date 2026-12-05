/** Live camera: point it at something and ask straight away. */
import { app } from './app';
import { $, el, toast } from './dom';
/* ── Live camera: point it at something and ask straight away ── */
export let camStream: MediaStream | null = null;
export const CAM_ASKS = [
  'What is this?',
  'Read this to me',
  'Add these shifts to my calendar',
  'What does this error mean?',
  'Summarise this',
  'How much is this worth?',
];
export async function openCamera(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) return toast('This browser can’t use the camera.');
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
      audio: false,
    });
  } catch {
    return toast('Allow the camera for this site in your browser settings.');
  }
  const v = $<HTMLVideoElement>('camVideo');
  v.srcObject = camStream;
  $('cam').hidden = false;
  const chips = $('camChips');
  chips.textContent = '';
  for (const q of CAM_ASKS) {
    const b = el('button', undefined, q);
    b.onclick = () => void shootAndAsk(q);
    chips.appendChild(b);
  }
}
export function closeCamera(): void {
  for (const t of camStream?.getTracks() ?? []) t.stop();
  camStream = null;
  $('cam').hidden = true;
}
export async function shootAndAsk(question: string): Promise<void> {
  const v = $<HTMLVideoElement>('camVideo');
  if (!v.videoWidth) return toast('The camera isn’t ready yet.');
  const scale = (max: number): HTMLCanvasElement => {
    const k = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
    return c;
  };
  const big = scale(1568).toDataURL('image/jpeg', 0.85);
  const small = scale(160).toDataURL('image/jpeg', 0.7);
  closeCamera();
  app.addPending({ data: big.slice(big.indexOf(',') + 1), thumb: small });
  app.renderThumbs();
  app.send(question.trim() || 'What is this?');
}
