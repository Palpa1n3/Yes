/** Local speech-to-text with Whisper (Transformers.js + onnxruntime on the CPU). The
 *  model downloads once from Hugging Face into userData/models; audio never leaves the PC.
 *
 *  Memory (measured 29 Nov 2026 on the owner's PC, real speech): Whisper medium uses ~1.1 GB
 *  once loaded, then onnxruntime's memory pool grows to ~5.8 GB on the first sentence and stays
 *  there; base uses ~1.2 GB with the pool and ~0.4 GB without (1.2 s vs 1.6 s a sentence). So the
 *  always-on wake listener screens speech with base (pool off), only what's for Alton goes
 *  through the chosen model, and a big chosen model is let go after 10 idle minutes. */
import {
  MAX_RECORD_S,
  SAMPLE_RATE,
  WHISPER_MODELS,
  cleanTranscript,
  type SttStatus,
  type WhisperModel,
} from '@shared/voice';

export type Transcriber = ((
  audio: Float32Array,
  /** Vocabulary hint (names to spell like this); '' for none. */
  prompt?: string,
) => Promise<{ text: string } | Array<{ text: string }>>) & {
  /** Free the model's memory (onnxruntime keeps its pool until the session is released). */
  dispose?: () => unknown;
};

/** The small model that screens everything the always-on mic hears for the wake word. */
export const QUICK_MODEL: WhisperModel = 'base';
/** A bigger chosen model is let go after this long without use (it reloads in a few seconds). */
export const IDLE_RELEASE_MS = 10 * 60_000;

export interface WhisperDeps {
  /** Build a transcriber for a Hugging Face model id, reporting download progress (0–100).
   *  lean: no big memory pool (a little slower, much less memory). */
  load(
    modelId: string,
    onProgress: (pct: number) => void,
    opts?: { lean?: boolean },
  ): Promise<Transcriber>;
  model(): WhisperModel;
  onStatus(s: SttStatus): void;
  /** Words and names to prime the model with. */
  prompt?(): string;
  /** Fix the text afterwards (learnt mishearings, app names). */
  correct?(text: string): string;
  /** Whether a model is already downloaded (the quick listener never downloads by itself). */
  available?(model: WhisperModel): boolean;
  idleMs?: number;
}

export class WhisperService {
  private status: SttStatus;
  private loaded: { model: WhisperModel; run: Transcriber } | null = null;
  private loading: Promise<Transcriber> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** The chosen model was let go while idle (it still counts as ready: it reloads on demand). */
  private released: WhisperModel | null = null;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private quick: Transcriber | null = null;
  private quickLoading: Promise<Transcriber> | null = null;

  constructor(private readonly d: WhisperDeps) {
    this.status = { state: 'idle', progress: null, model: d.model() };
  }

  getStatus(): SttStatus {
    const model = this.d.model();
    const have = this.loaded?.model ?? this.released;
    if (have && have !== model) return { state: 'idle', progress: null, model };
    return { ...this.status, model };
  }

  private set(s: Omit<SttStatus, 'model'>, model: WhisperModel): void {
    this.status = { ...s, model };
    this.d.onStatus(this.getStatus());
  }

  /** Download (first time) and load the chosen model. Safe to call repeatedly. */
  prepare(): Promise<Transcriber> {
    const model = this.d.model();
    if (this.loaded?.model === model) return Promise.resolve(this.loaded.run);
    if (this.loading) return this.loading;
    // Reloading after an idle release happens quietly (the listener stays "ready").
    const quiet = this.released === model;
    if (this.loaded) {
      // A different model was chosen: free the old one's memory.
      const old = this.loaded.run;
      this.loaded = null;
      void Promise.resolve()
        .then(() => old.dispose?.())
        .catch(() => undefined);
    }
    if (!quiet) this.set({ state: 'loading', progress: null }, model);
    let lastPct = -1;
    this.loading = this.d
      .load(
        WHISPER_MODELS[model].id,
        (pct) => {
          const p = Math.max(0, Math.min(100, Math.round(pct)));
          if (p === lastPct || quiet) return;
          lastPct = p;
          this.set({ state: p >= 100 ? 'loading' : 'downloading', progress: p }, model);
        },
        { lean: model === QUICK_MODEL },
      )
      .then((run) => {
        this.loaded = { model, run };
        this.released = null;
        if (!quiet || this.status.state !== 'ready')
          this.set({ state: 'ready', progress: null }, model);
        this.touch();
        return run;
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.released = null;
        this.set(
          {
            state: 'error',
            progress: null,
            error: /fetch|network|ENOTFOUND|ECONN|EAI_AGAIN|Unauthorized|404/i.test(msg)
              ? "Couldn't download the speech model. Check your internet connection and try again."
              : `The speech model failed to load: ${msg.slice(0, 160)}`,
          },
          model,
        );
        throw err;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  /** (Re)start the idle countdown for a big chosen model. */
  private touch(): void {
    if (this.idle) clearTimeout(this.idle);
    this.idle = null;
    if (!this.loaded || this.loaded.model === QUICK_MODEL) return;
    const t = setTimeout(() => this.release(), this.d.idleMs ?? IDLE_RELEASE_MS);
    (t as { unref?: () => void }).unref?.();
    this.idle = t;
  }

  /** Let the chosen model go (after any transcription in progress). */
  private release(): void {
    this.idle = null;
    this.queue = this.queue.then(async () => {
      const l = this.loaded;
      if (!l || this.loading) return;
      this.loaded = null;
      this.released = l.model;
      try {
        await l.run.dispose?.();
      } catch {
        /* nothing more to free */
      }
    });
  }

  private async run(run: Transcriber, audio: Float32Array, raw: boolean): Promise<string> {
    const out = await run(audio, raw ? '' : (this.d.prompt?.() ?? ''));
    const text = cleanTranscript(
      (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text) ?? '',
    );
    return raw || !text ? text : (this.d.correct?.(text) ?? text);
  }

  private clip(samples: Float32Array): Float32Array {
    return samples.length > SAMPLE_RATE * MAX_RECORD_S
      ? samples.slice(0, SAMPLE_RATE * MAX_RECORD_S)
      : samples;
  }

  /** Text for 16 kHz mono audio, with the chosen model. One transcription at a time. */
  transcribe(samples: Float32Array, raw = false): Promise<string> {
    const audio = this.clip(samples);
    const job = this.queue.then(async () => {
      if (audio.length < SAMPLE_RATE * 0.3) return '';
      const run = await this.prepare();
      try {
        return await this.run(run, audio, raw);
      } finally {
        this.touch();
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** A quick first listen (is this for Alton?) with the small model, which screens everything
   *  the always-on mic hears. Uses the chosen model when that is the small one, or when the small
   *  one isn't downloaded. */
  transcribeQuick(samples: Float32Array): Promise<string> {
    if (this.d.model() === QUICK_MODEL || !this.d.available?.(QUICK_MODEL))
      return this.transcribe(samples);
    const audio = this.clip(samples);
    const job = this.queue.then(async () => {
      if (audio.length < SAMPLE_RATE * 0.3) return '';
      return this.run(await this.prepareQuick(), audio, false);
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** Whether quick listens use a different (smaller) model than the chosen one. */
  quickIsSeparate(): boolean {
    return this.d.model() !== QUICK_MODEL && !!this.d.available?.(QUICK_MODEL);
  }

  private prepareQuick(): Promise<Transcriber> {
    if (this.quick) return Promise.resolve(this.quick);
    this.quickLoading ??= this.d
      .load(WHISPER_MODELS[QUICK_MODEL].id, () => undefined, { lean: true })
      .then((run) => (this.quick = run))
      .finally(() => {
        this.quickLoading = null;
      });
    return this.quickLoading;
  }
}

/** The real loader: Transformers.js on onnxruntime-node, cached under `cacheDir`. */
export function transformersLoader(cacheDir: string): WhisperDeps['load'] {
  return async (modelId, onProgress, opts) => {
    const t = await import('@huggingface/transformers');
    t.env.cacheDir = cacheDir;
    t.env.allowLocalModels = false;
    // Overall progress across the model's files, by bytes.
    const files = new Map<string, { loaded: number; total: number }>();
    const asr = await t.pipeline('automatic-speech-recognition', modelId, {
      dtype: 'q8',
      device: 'cpu',
      // Lean: no memory pool (it never shrinks once grown).
      ...(opts?.lean ? { session_options: { enableCpuMemArena: false } } : {}),
      progress_callback: (p: {
        status: string;
        file?: string;
        loaded?: number;
        total?: number;
      }) => {
        if (p.status !== 'progress' || !p.file || !p.total) return;
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        if (total > 1_000_000) onProgress((loaded / total) * 100);
      },
    });
    const run: Transcriber = async (audio, prompt) => {
      if (prompt) {
        try {
          return { text: await promptedRun(asr, audio, prompt) };
        } catch {
          /* fall through to the plain way */
        }
      }
      return (await asr(audio, { chunk_length_s: 30 })) as
        { text: string } | Array<{ text: string }>;
    };
    run.dispose = () => (asr as { dispose?: () => Promise<unknown> }).dispose?.();
    return run;
  };
}

/** Whisper with a "previous text" prompt: the vocabulary goes in before the audio is decoded,
 *  which makes the model spell those names and words the way they're written there. */
async function promptedRun(asr: unknown, audio: Float32Array, prompt: string): Promise<string> {
  type Tok = {
    encode(t: string, o?: { add_special_tokens?: boolean }): number[];
    decode(ids: number[], o?: { skip_special_tokens?: boolean }): string;
  };
  const p = asr as {
    processor(a: Float32Array): Promise<{ input_features: unknown }>;
    tokenizer: Tok;
    model: {
      generation_config: unknown;
      _retrieve_init_tokens(c: unknown): number[];
      generate(o: Record<string, unknown>): Promise<{ tolist(): Array<Array<number | bigint>> }>;
    };
  };
  const prev = p.tokenizer.encode('<|startofprev|>', { add_special_tokens: false });
  if (prev.length !== 1) throw new Error('No prompt token');
  const promptIds = p.tokenizer.encode(` ${prompt}`, { add_special_tokens: false }).slice(-180);
  const init = p.model._retrieve_init_tokens(p.model.generation_config);
  const start = [...prev, ...promptIds, ...init].map(Number);
  const { input_features } = await p.processor(audio);
  const out = await p.model.generate({
    inputs: input_features,
    decoder_input_ids: start,
    max_new_tokens: 160,
  });
  const seq = (out.tolist()[0] ?? []).map(Number).slice(start.length);
  return p.tokenizer.decode(seq, { skip_special_tokens: true }).trim();
}
