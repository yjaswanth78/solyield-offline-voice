import { pipeline } from '@huggingface/transformers';
import { isAudioSilent } from '../utils/audio';
import type { TranscriptResult } from './types';

export class AsrEngine {
  private transcriber: any = null;
  private modelId = 'onnx-community/whisper-tiny.en';

  async initialize(
    modelId?: string,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    if (modelId) this.modelId = modelId;
    if (this.transcriber) return;

    const progress_callback = (info: any) => {
      if (info?.status === 'progress' && typeof info.progress === 'number') {
        onProgress?.(`Loading Whisper ASR: ${Math.round(info.progress)}%`);
      }
    };

    try {
      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
      this.transcriber = await pipeline(
        'automatic-speech-recognition',
        this.modelId,
        {
          dtype: 'q8',
          device: hasWebGpu ? 'webgpu' : 'wasm',
          progress_callback,
        }
      );
    } catch {
      this.transcriber = await pipeline(
        'automatic-speech-recognition',
        this.modelId,
        { dtype: 'q8', device: 'wasm', progress_callback }
      );
    }
  }

  async transcribe(
    audio: Float32Array,
    domainPrompt?: string,
    onProgress?: (msg: string) => void
  ): Promise<TranscriptResult> {
    if (!this.transcriber) {
      await this.initialize(undefined, onProgress);
    }

    if (isAudioSilent(audio)) {
      return { text: '', latencyMs: 0, isSilence: true };
    }

    const start = performance.now();
    const result = await this.transcriber(audio, {
      ...(domainPrompt ? { initial_prompt: domainPrompt } : {}),
    });
    const latencyMs = Math.round(performance.now() - start);

    const text = Array.isArray(result)
      ? result.map((r: any) => r.text).join(' ').trim()
      : (result?.text ?? '').trim();

    return { text, latencyMs, isSilence: false };
  }
}
