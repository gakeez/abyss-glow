class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(0);
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) {
      return true;
    }

    const inputData = input[0];
    const sourceSampleRate = sampleRate;
    const targetSampleRate = 16000;

    const nextBuffer = new Float32Array(this._buffer.length + inputData.length);
    nextBuffer.set(this._buffer);
    nextBuffer.set(inputData, this._buffer.length);
    this._buffer = nextBuffer;

    const ratio = sourceSampleRate / targetSampleRate;
    const outputLength = Math.floor(this._buffer.length / ratio);

    if (outputLength > 0) {
      const output = new Int16Array(outputLength);

      for (let index = 0; index < outputLength; index += 1) {
        const sourceIndex = index * ratio;
        const lowerIndex = Math.floor(sourceIndex);
        const upperIndex = Math.min(lowerIndex + 1, this._buffer.length - 1);
        const interpolation = sourceIndex - lowerIndex;
        const sample =
          this._buffer[lowerIndex] * (1 - interpolation) +
          this._buffer[upperIndex] * interpolation;

        output[index] = Math.max(
          -32768,
          Math.min(32767, Math.round(sample * 32767)),
        );
      }

      const consumed = Math.ceil(outputLength * ratio);
      this._buffer = this._buffer.slice(consumed);

      this.port.postMessage(output.buffer, [output.buffer]);
    }

    return true;
  }
}

registerProcessor("audio-processor", AudioProcessor);
