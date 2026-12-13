import type {
  AudioResult,
  TranscriptResult,
  VoiceConfig,
  VoiceEngine,
  VoiceOptions,
} from './types';

export class OfflineVoiceEngine implements VoiceEngine {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (err: Error) => void;
      onProgress?: (msg: string) => void;
    }
  >();
  private currentSource: AudioBufferSourceNode | null = null;
  private audioCtx: AudioContext | null = null;

  private getWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./voice.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent) => {
        const { id, type, message, ok, result, error } = event.data;
        const entry = this.pending.get(id);
        if (!entry) return;

        if (type === 'progress') {
          entry.onProgress?.(message);
          return;
        }

        this.pending.delete(id);
        if (ok) entry.resolve(result);
        else entry.reject(new Error(error || 'Worker error'));
      };
      this.worker.onerror = (err) => {
        for (const [, entry] of this.pending) {
          entry.reject(new Error(err.message || 'Worker crashed'));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  private callWorker<T>(
    payload: Record<string, any>,
    onProgress?: (msg: string) => void
  ): Promise<T> {
    const id = this.nextId++;
    const worker = this.getWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      worker.postMessage({ id, ...payload });
    });
  }

  async initialize(
    config?: VoiceConfig,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    await this.callWorker(
      {
        type: 'init',
        asrModel: config?.asrModel,
        ttsModel: config?.ttsModel,
      },
      onProgress
    );
  }

  async transcribe(
    audio: Float32Array,
    _sampleRate: number,
    domainPrompt?: string,
    onProgress?: (msg: string) => void
  ): Promise<TranscriptResult> {
    return this.callWorker<TranscriptResult>(
      {
        type: 'transcribe',
        audio,
        domainPrompt,
      },
      onProgress
    );
  }

  async synthesize(
    text: string,
    options?: VoiceOptions,
    onProgress?: (msg: string) => void
  ): Promise<AudioResult> {
    return this.callWorker<AudioResult>(
      {
        type: 'synthesize',
        text,
        voice: options?.voice,
        speed: options?.speed,
      },
      onProgress
    );
  }

  async playAudio(
    audio: Float32Array,
    sampleRate: number,
    onEnded?: () => void
  ): Promise<void> {
    this.cancel();
    this.audioCtx = new AudioContext({ sampleRate });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    const buffer = this.audioCtx.createBuffer(1, audio.length, sampleRate);
    buffer.getChannelData(0).set(audio);

    const source = this.audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audioCtx.destination);
    source.onended = () => {
      this.currentSource = null;
      onEnded?.();
    };
    this.currentSource = source;
    source.start();
  }

  cancel(): void {
    if (this.currentSource) {
      try {
        this.currentSource.stop();
      } catch {
        // ignore if already stopped
      }
      this.currentSource = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  async dispose(): Promise<void> {
    this.cancel();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}
