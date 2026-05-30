type PlaybackStateHandler = (isPlaying: boolean) => void;

function convertPcm16ToFloat32(pcmData: ArrayBuffer) {
  const pcm16 = new Int16Array(pcmData);
  const float32 = new Float32Array(pcm16.length);

  for (let index = 0; index < pcm16.length; index += 1) {
    float32[index] = pcm16[index] / 32768;
  }

  return float32;
}

export class AudioPlayer {
  private audioContext: AudioContext;
  private nextStartTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private readonly onPlaybackStateChange?: PlaybackStateHandler;

  constructor(onPlaybackStateChange?: PlaybackStateHandler) {
    this.audioContext = new AudioContext({
      sampleRate: 24000,
      latencyHint: "interactive",
    });
    this.onPlaybackStateChange = onPlaybackStateChange;
  }

  async resume() {
    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }
  }

  async play(pcmData: ArrayBuffer) {
    await this.resume();

    const float32Data = convertPcm16ToFloat32(pcmData);
    const audioBuffer = this.audioContext.createBuffer(
      1,
      float32Data.length,
      24000,
    );

    audioBuffer.copyToChannel(float32Data, 0);

    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.audioContext.destination);

    const startTime = Math.max(this.audioContext.currentTime, this.nextStartTime);
    this.nextStartTime = startTime + audioBuffer.duration;

    const wasIdle = this.sources.size === 0;
    this.sources.add(source);

    if (wasIdle) {
      this.onPlaybackStateChange?.(true);
    }

    source.onended = () => {
      source.disconnect();
      this.sources.delete(source);

      if (this.sources.size === 0) {
        this.nextStartTime = this.audioContext.currentTime;
        this.onPlaybackStateChange?.(false);
      }
    };

    source.start(startTime);
  }

  stop() {
    if (this.sources.size > 0) {
      this.sources.forEach((source) => {
        try {
          source.stop(0);
        } catch {
          // Ignore stopping a source that already ended.
        }

        source.disconnect();
      });
    }

    this.sources.clear();
    this.nextStartTime = this.audioContext.currentTime;
    this.onPlaybackStateChange?.(false);
  }

  async dispose() {
    this.stop();

    if (this.audioContext.state !== "closed") {
      await this.audioContext.close();
    }
  }
}
