export type AudioCaptureSession = {
  stop: () => void;
};

const TARGET_CHUNK_MS = 100;
const TARGET_SAMPLE_RATE = 16000;
const TARGET_CHUNK_BYTES = (TARGET_SAMPLE_RATE * TARGET_CHUNK_MS * 2) / 1000;

function concatChunks(chunks: Uint8Array[], totalBytes: number) {
  const combined = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return combined.buffer;
}

export async function startAudioCapture(
  onAudioData: (pcm16Buffer: ArrayBuffer) => void,
): Promise<AudioCaptureSession> {
  if (typeof window === "undefined") {
    throw new Error("Audio capture is only available in the browser.");
  }

  if (typeof AudioWorkletNode === "undefined") {
    throw new Error("This browser does not support AudioWorklet.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const trackSettings = stream.getAudioTracks()[0]?.getSettings();
  const sourceSampleRate = trackSettings?.sampleRate ?? 48000;
  const audioContext = new AudioContext({
    sampleRate: sourceSampleRate,
    latencyHint: "interactive",
  });

  await audioContext.audioWorklet.addModule("/audio-processor.js");
  await audioContext.resume();

  const source = audioContext.createMediaStreamSource(stream);
  const workletNode = new AudioWorkletNode(audioContext, "audio-processor");

  let bufferedBytes = 0;
  let bufferedChunks: Uint8Array[] = [];
  let stopped = false;

  const flushBufferedAudio = () => {
    if (!bufferedBytes) {
      return;
    }

    const nextBuffer = concatChunks(bufferedChunks, bufferedBytes);
    bufferedChunks = [];
    bufferedBytes = 0;
    onAudioData(nextBuffer);
  };

  workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
    if (stopped) {
      return;
    }

    const chunk = new Uint8Array(event.data);
    bufferedChunks.push(chunk);
    bufferedBytes += chunk.byteLength;

    if (bufferedBytes >= TARGET_CHUNK_BYTES) {
      flushBufferedAudio();
    }
  };

  source.connect(workletNode);

  return {
    stop: () => {
      if (stopped) {
        return;
      }

      stopped = true;
      workletNode.port.onmessage = null;
      bufferedChunks = [];
      bufferedBytes = 0;
      source.disconnect();
      workletNode.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void audioContext.close();
    },
  };
}
