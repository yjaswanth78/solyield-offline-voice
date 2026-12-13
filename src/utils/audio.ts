export async function decodeAudioTo16kHz(blobOrFile: Blob): Promise<Float32Array> {
  const arrayBuffer = await blobOrFile.arrayBuffer();
  const audioCtx = new AudioContext({ sampleRate: 16000 });
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  const channelData = audioBuffer.getChannelData(0);
  await audioCtx.close();
  return channelData;
}

export function isAudioSilent(audio: Float32Array, threshold = 0.005): boolean {
  let sumSquares = 0;
  for (let i = 0; i < audio.length; i++) {
    sumSquares += audio[i] * audio[i];
  }
  const rms = Math.sqrt(sumSquares / Math.max(1, audio.length));
  return rms < threshold;
}
