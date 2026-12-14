/** The guitar tuner on the phone: uses the phone's microphone while the card is open, shows the
 *  string you played and whether to tighten or loosen it. Nothing is saved or sent. */
import { TUNINGS, Steady, detectPitch, read, tuningById } from '@shared/tuner';
import { CHECK_SIZE, StrumWaiter, checkChord, loudness } from '@shared/chord-check';
import { CHORD_NAMES, drawChord } from '@shared/guitar';
import { Onsets, PROGRESSIONS, PlayAlong, SPEEDS } from '@shared/play-along';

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

/** Strum along to a beat on screen and see how close you were. Returns a function that stops. */
export function openPlayInTime(box: HTMLElement, toast: (text: string) => void): () => void {
  box.textContent = '';
  const set = make('select', 'inp');
  for (const p of PROGRESSIONS) {
    const o = make('option', undefined, p.label);
    o.value = p.id;
    set.append(o);
  }
  const speed = make('select', 'inp');
  for (const s of SPEEDS) {
    const o = make('option', undefined, `${s} beats a minute`);
    o.value = String(s);
    speed.append(o);
  }
  speed.value = '60';
  const big = make('div', undefined, '');
  big.style.cssText = 'font-size:48px;text-align:center;margin:8px 0 0';
  const sub = make('div', 'muted', 'Four counts, then one strum on every beat.');
  sub.style.textAlign = 'center';
  const dots = make('div');
  dots.style.cssText = 'display:flex;justify-content:center;gap:12px;margin:12px 0';
  const dot = [1, 2, 3, 4].map(() => {
    const d = make('span');
    d.style.cssText = 'width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,.15)';
    dots.append(d);
    return d;
  });
  const results = make('div');
  const go = make('button', 'btn full', 'Start playing');
  go.type = 'button';
  const close = make('button', 'btn full', 'Close');
  close.type = 'button';
  box.append(set, speed, big, sub, dots, results, go, close);

  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let listening = 0;
  let showing = 0;
  let run = 0;
  const hush = (): void => {
    run++;
    window.clearInterval(listening);
    window.clearInterval(showing);
    stream?.getTracks().forEach((t) => t.stop());
    void ctx?.close();
    stream = null;
    ctx = null;
    big.textContent = '';
    dot.forEach((d) => (d.style.background = 'rgba(255,255,255,.15)'));
    set.disabled = speed.disabled = false;
    go.textContent = 'Start playing';
  };
  const stop = (): void => {
    hush();
    box.textContent = '';
  };
  close.onclick = stop;

  const start = async (): Promise<void> => {
    hush();
    const mine = run;
    results.textContent = '';
    set.disabled = speed.disabled = true;
    go.textContent = 'Stop';
    const chords = (PROGRESSIONS.find((p) => p.id === set.value) ?? PROGRESSIONS[0]).chords;
    try {
      const got = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      // Stopped or closed while the microphone was still opening.
      if (mine !== run) return got.getTracks().forEach((t) => t.stop());
      stream = got;
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const onsets = new Onsets();
      const play = new PlayAlong(chords, Number(speed.value), performance.now());
      listening = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        const now = performance.now();
        if (onsets.push(loudness(buf), now)) play.strum(now - 20);
      }, 20);
      showing = window.setInterval(() => {
        const v = play.view(performance.now());
        if (v.done) {
          const { lines } = play.result();
          hush();
          sub.textContent = '';
          for (const l of lines) results.append(make('p', undefined, l));
          return;
        }
        big.textContent = v.countIn ? String(v.countIn) : v.chord;
        sub.textContent = v.countIn ? `Get ready for ${v.chord}` : v.next ? `next ${v.next}` : '';
        dot.forEach(
          (d, i) => (d.style.background = v.beat === i + 1 ? '#34d399' : 'rgba(255,255,255,.15)'),
        );
      }, 30);
    } catch {
      toast('Allow the microphone to play in time.');
      hush();
    }
  };
  go.onclick = () => {
    if (go.textContent === 'Stop') hush();
    else void start();
  };
  return stop;
}
