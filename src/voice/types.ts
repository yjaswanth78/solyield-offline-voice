export interface VoiceConfig {
  asrModel?: string;
  ttsModel?: string;
  domainPrompt?: string;
}

export interface TranscriptResult {
  text: string;
  latencyMs: number;
  isSilence?: boolean;
}

export interface VoiceOptions {
  voice?: string;
  speed?: number;
}

export interface AudioResult {
  audio: Float32Array;
  sampleRate: number;
  latencyMs: number;
}

export interface VoiceEngine {
  initialize(config?: VoiceConfig): Promise<void>;
  transcribe(audio: Float32Array, sampleRate: number): Promise<TranscriptResult>;
  synthesize(text: string, options?: VoiceOptions): Promise<AudioResult>;
  cancel(): void;
  dispose(): Promise<void>;
}

export interface AgentAdapter {
  sendMessage(input: {
    sessionId: string;
    message: string;
  }): Promise<{ response: string; sessionId: string }>;
}
