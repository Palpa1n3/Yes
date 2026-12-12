/** Listens to the microphone for the tuner and reports a steady pitch about ten times a second.
 *  The sound is analysed in memory only. Works in the PC app and in the phone app. */
import { Steady, detectPitch } from '@shared/tuner';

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
