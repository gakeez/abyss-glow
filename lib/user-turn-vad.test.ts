import { describe, expect, it } from "vitest";
import {
  createUserTurnVad,
  normalizeUserTurnVadMetadata,
  USER_TURN_VAD_SCHEMA_VERSION,
} from "./user-turn-vad";

const SAMPLE_RATE = 16000;

function pcmFrame({
  amplitude = 0,
  ms = 100,
  peakAtStart = false,
}: {
  amplitude?: number;
  ms?: number;
  peakAtStart?: boolean;
} = {}) {
  const sampleCount = Math.round((SAMPLE_RATE * ms) / 1000);
  const samples = new Int16Array(sampleCount);

  for (let index = 0; index < sampleCount; index += 1) {
    const sample = amplitude * Math.sin((2 * Math.PI * 440 * index) / SAMPLE_RATE);
    samples[index] = Math.round(sample * 32767);
  }

  if (peakAtStart && samples.length) {
    samples[0] = 32767;
  }

  return samples.buffer;
}

describe("user turn VAD", () => {
  it("starts after sustained speech frames", () => {
    const vad = createUserTurnVad();

    expect(vad.processFrame(pcmFrame()).action).toBe("none");
    expect(vad.processFrame(pcmFrame({ amplitude: 0.018 })).action).toBe("none");

    const started = vad.processFrame(pcmFrame({ amplitude: 0.018 }));
    expect(started.action).toBe("start");
    expect(vad.isSpeaking()).toBe(true);
  });

  it("does not start on an isolated peak noise frame", () => {
    const vad = createUserTurnVad();

    expect(vad.processFrame(pcmFrame({ peakAtStart: true })).action).toBe("none");
    expect(vad.isSpeaking()).toBe(false);
  });

  it("keeps a short thinking pause inside the same turn", () => {
    const vad = createUserTurnVad();

    vad.processFrame(pcmFrame({ amplitude: 0.018 }));
    expect(vad.processFrame(pcmFrame({ amplitude: 0.018 })).action).toBe("start");

    for (let index = 0; index < 7; index += 1) {
      expect(vad.processFrame(pcmFrame()).action).toBe("continue");
    }

    expect(vad.processFrame(pcmFrame({ amplitude: 0.018 })).action).toBe(
      "continue",
    );
    expect(vad.isSpeaking()).toBe(true);
  });

  it("ends after sustained silence and trims excess postroll", () => {
    const vad = createUserTurnVad();

    vad.processFrame(pcmFrame({ amplitude: 0.018 }));
    vad.processFrame(pcmFrame({ amplitude: 0.018 }));

    let result = vad.processFrame(pcmFrame());
    for (let index = 1; index < 12; index += 1) {
      result = vad.processFrame(pcmFrame());
    }

    expect(result.action).toBe("end");
    expect(result.trimTrailingAudioMs).toBe(600);
    expect(result.metadata).toMatchObject({
      schemaVersion: USER_TURN_VAD_SCHEMA_VERSION,
      trailingPostrollMs: 600,
    });
    expect(vad.isSpeaking()).toBe(false);
  });

  it("force-ends long turns with quality flags", () => {
    const vad = createUserTurnVad({ maxTurnMs: 500 });
    let result = vad.processFrame(pcmFrame({ amplitude: 0.04 }));

    for (let index = 0; index < 6 && result.action !== "force_end"; index += 1) {
      result = vad.processFrame(pcmFrame({ amplitude: 0.04 }));
    }

    expect(result.action).toBe("force_end");
    expect(result.metadata?.qualityFlags).toEqual(
      expect.arrayContaining(["long_turn", "forced_end", "boundary_uncertain"]),
    );
  });

  it("normalizes persisted metadata and drops unknown flags", () => {
    const metadata = normalizeUserTurnVadMetadata({
      schemaVersion: USER_TURN_VAD_SCHEMA_VERSION,
      speechDurationMs: 850.2,
      leadingPrerollMs: 3000,
      trailingPostrollMs: 600,
      noiseFloorRms: 0.012345,
      averageSpeechRms: 0.018765,
      peak: 0.22,
      qualityFlags: ["short_speech", "unknown", "short_speech"],
    });

    expect(metadata).toEqual({
      schemaVersion: USER_TURN_VAD_SCHEMA_VERSION,
      speechDurationMs: 850,
      leadingPrerollMs: 3000,
      trailingPostrollMs: 600,
      noiseFloorRms: 0.01235,
      averageSpeechRms: 0.01877,
      peak: 0.22,
      qualityFlags: ["short_speech"],
    });
  });
});
