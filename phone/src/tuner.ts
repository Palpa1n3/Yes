/** The guitar tuner on the phone: uses the phone's microphone while the card is open, shows the
 *  string you played and whether to tighten or loosen it. Nothing is saved or sent. */
import { TUNINGS, Steady, detectPitch, read, tuningById } from '@shared/tuner';
import { CHECK_SIZE, StrumWaiter, checkChord, loudness } from '@shared/chord-check';
import { CHORD_NAMES, drawChord } from '@shared/guitar';

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Draw the tuner into the box. Returns a function that stops listening. */
export function openTuner(box: HTMLElement, toast: (text: string) => void): () => void {
  box.textContent = '';
  const pick = make('select', 'inp');
  for (const t of TUNINGS) {
    const o = make('option', undefined, t.label);
    o.value = t.id;
    pick.append(o);
  }
  const note = make('div', undefined, '–');
  note.style.cssText = 'font-size:48px;text-align:center;margin:8px 0 0';
  const info = make('div', 'muted', 'Listening… play one string');
  info.style.textAlign = 'center';
  const bar = make('div');
  bar.style.cssText =
    'position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.15);margin:12px 0';
  const needle = make('div');
  needle.style.cssText =
    'position:absolute;top:-2px;width:8px;height:16px;border-radius:4px;left:50%;transform:translateX(-50%);background:#888';
  bar.append(needle);
  const advice = make('p', undefined, '');
  advice.style.textAlign = 'center';
  const stopBtn = make('button', 'btn full', 'Stop tuner');
  stopBtn.type = 'button';
  box.append(pick, note, info, bar, advice, stopBtn);

  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let timer = 0;
  const stop = (): void => {
    window.clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close();
    stream = null;
    ctx = null;
    box.textContent = '';
  };
  stopBtn.onclick = stop;

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const steady = new Steady(5);
      const rate = ctx.sampleRate;
      timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        const hz = steady.push(detectPitch(buf, rate));
        if (hz === null) {
          note.textContent = '–';
          advice.textContent = '';
          needle.style.left = '50%';
          return;
        }
        const r = read(hz, tuningById(pick.value));
        note.textContent = r.string;
        info.textContent = `${r.hz} Hz · string ${r.number} · ${r.cents > 0 ? '+' : ''}${r.cents} cents`;
        advice.textContent = r.advice;
        needle.style.left = `${Math.max(-50, Math.min(50, r.cents)) + 50}%`;
        needle.style.background = r.state === 'in-tune' ? '#34d399' : '#fbbf24';
      }, 100);
    } catch {
      toast('Allow the microphone to use the tuner.');
      stop();
    }
  })();
  return stop;
}

/** Strum a chord and see which of its notes came through. Returns a function that stops. */
export function openChordCheck(box: HTMLElement, toast: (text: string) => void): () => void {
  box.textContent = '';
  const pick = make('select', 'inp');
  for (const name of CHORD_NAMES) {
    const o = make('option', undefined, name);
    o.value = name;
    pick.append(o);
  }
  pick.value = 'Em';
  const shape = make('pre', undefined, drawChord(pick.value)?.diagram ?? '');
  shape.style.cssText = 'font-size:13px;line-height:1.2;text-align:center';
  const info = make('p', 'muted', 'Listening… strum once and let it ring');
  const advice = make('div');
  const stopBtn = make('button', 'btn full', 'Stop listening');
  stopBtn.type = 'button';
  box.append(pick, shape, info, advice, stopBtn);
  pick.onchange = () => {
    shape.textContent = drawChord(pick.value)?.diagram ?? '';
    info.textContent = 'Listening… strum once and let it ring';
    advice.textContent = '';
  };

  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let timer = 0;
  let stopped = false;
  const stop = (): void => {
    stopped = true;
    window.clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close();
    stream = null;
    ctx = null;
    box.textContent = '';
  };
  stopBtn.onclick = stop;

  void (async () => {
    try {
      const got = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (stopped) return got.getTracks().forEach((t) => t.stop());
      stream = got;
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = CHECK_SIZE;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(CHECK_SIZE);
      const waiter = new StrumWaiter();
      const rate = ctx.sampleRate;
      timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        if (!waiter.push(loudness(buf.subarray(CHECK_SIZE - 4096)), Date.now())) return;
        const r = checkChord(pick.value, buf, rate);
        if (!r) return;
        info.textContent = `Heard: ${r.heard.join(' ') || 'none of its notes'}${r.missing.length ? ` · missing ${r.missing.join(' ')}` : ''}${r.extra.length ? ` · also ${r.extra.join(' ')}` : ''}`;
        advice.textContent = '';
        for (const a of r.advice) advice.append(make('p', undefined, a));
      }, 80);
    } catch {
      toast('Allow the microphone to check a chord.');
      stop();
    }
  })();
  return stop;
}
