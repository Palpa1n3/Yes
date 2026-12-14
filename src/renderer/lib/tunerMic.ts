/** Listens to the microphone for the tuner and reports a steady pitch about ten times a second.
 *  The sound is analysed in memory only. Works in the PC app and in the phone app. */
import { Steady, detectPitch } from '@shared/tuner';
import { CHECK_SIZE, StrumWaiter, loudness } from '@shared/chord-check';
import { Onsets } from '@shared/play-along';

export interface TunerListener {
  stop(): void;
}

/** Start listening. `onPitch` gets Hz, or null when the room is quiet. Throws if the mic is refused. */
export async function listenForPitch(onPitch: (hz: number | null) => void): Promise<TunerListener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 8192;
  source.connect(analyser); // not connected to the speakers, so there is no feedback
  const buf = new Float32Array(analyser.fftSize);
  const steady = new Steady(5);
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    onPitch(steady.push(detectPitch(buf, ctx.sampleRate)));
  }, 100);
  return {
    stop() {
      window.clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}

/** Listen for strums: `onStrum` gets the sound a moment after each one. */
export async function listenForStrums(
  onStrum: (sound: Float32Array, sampleRate: number) => void,
): Promise<TunerListener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = CHECK_SIZE;
  source.connect(analyser);
  const buf = new Float32Array(CHECK_SIZE);
  const waiter = new StrumWaiter();
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    // Only the newest slice says whether a strum just happened.
    if (waiter.push(loudness(buf.subarray(CHECK_SIZE - 4096)), Date.now()))
      onStrum(buf, ctx.sampleRate);
  }, 80);
  return {
    stop() {
      window.clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}

/** Listen for the moment of each strum (milliseconds on the `performance.now()` clock). */
export async function listenForOnsets(onStrum: (at: number) => void): Promise<TunerListener> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const onsets = new Onsets();
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    const now = performance.now();
    // Noticed about 20 ms after it happened: half of the slice, on average.
    if (onsets.push(loudness(buf), now)) onStrum(now - 20);
  }, 20);
  return {
    stop() {
      window.clearInterval(timer);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
