import { KokoroTTS } from 'kokoro-js';
import type { AudioResult, VoiceOptions } from './types';

export class TtsEngine {
  private tts: any = null;
  private modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';

  async initialize(
    modelId?: string,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    if (modelId) this.modelId = modelId;
    if (this.tts) return;

    const progress_callback = (info: any) => {
      if (info?.status === 'progress' && typeof info.progress === 'number') {
        const pct = Math.round(info.progress);
        onProgress?.(
          pct >= 100
            ? 'Compiling Kokoro ONNX runtime...'
            : `Downloading Kokoro TTS: ${pct}%`
        );
      }
    };

    // Always use wasm with q8 for reliable, uncorrupted English speech
    this.tts = await KokoroTTS.from_pretrained(this.modelId, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback,
    });
    onProgress?.('Kokoro TTS ready');
  }

  async synthesize(
    text: string,
    options?: VoiceOptions,
    onProgress?: (msg: string) => void
  ): Promise<AudioResult> {
    if (!this.tts) {
      await this.initialize(undefined, onProgress);
    }

    onProgress?.('Generating speech audio...');
    const start = performance.now();
    const result = await this.tts.generate(text, {
      voice: options?.voice ?? 'af_heart',
      speed: options?.speed ?? 1.0,
    });
    const latencyMs = Math.round(performance.now() - start);

    return {
      audio: result.audio,
      sampleRate: result.sampling_rate ?? 24000,
      latencyMs,
    };
  }
}
