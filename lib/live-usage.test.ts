import { describe, expect, it } from "vitest";
import {
  createLiveUsageSnapshot,
  normalizeLiveUsageSnapshot,
  recordClientAudioChunk,
  recordLiveUsageMetadata,
} from "./live-usage";

describe("live usage metadata", () => {
  it("parses camelCase usage metadata", () => {
    const snapshot = createLiveUsageSnapshot({
      model: "gemini-2.5-flash-native-audio-preview-12-2025",
      voiceName: "Kore",
    });

    const recorded = recordLiveUsageMetadata(
      snapshot,
      {
        promptTokenCount: 123,
        responseTokenCount: 45,
        totalTokenCount: 168,
        thoughtsTokenCount: 0,
        promptTokensDetails: [
          { modality: "TEXT", tokenCount: 23 },
          { modality: "AUDIO", tokenCount: 100 },
        ],
        responseTokensDetails: [{ modality: "AUDIO", tokenCount: 45 }],
      },
      1000,
    );

    expect(recorded).toBe(true);
    expect(snapshot).toMatchObject({
      usageEventCount: 1,
      firstUsageAt: 1000,
      lastUsageAt: 1000,
      promptTokenCount: 123,
      responseTokenCount: 45,
      totalTokenCount: 168,
      thoughtsTokenCount: 0,
      inputTextTokens: 23,
      inputAudioTokens: 100,
      outputAudioTokens: 45,
    });
    expect(snapshot.rawLastUsageJson).toContain("promptTokenCount");
  });

  it("parses snake_case usage metadata", () => {
    const snapshot = createLiveUsageSnapshot({
      model: "gemini-live",
      voiceName: "Kore",
    });

    recordLiveUsageMetadata(
      snapshot,
      {
        prompt_token_count: 32,
        response_token_count: 11,
        total_token_count: 43,
        prompt_tokens_details: [
          { modality: "TEXT", token_count: 7 },
          { modality: "AUDIO", token_count: 25 },
        ],
        response_tokens_details: [{ modality: "AUDIO", token_count: 11 }],
      },
      2000,
    );

    expect(snapshot.promptTokenCount).toBe(32);
    expect(snapshot.responseTokenCount).toBe(11);
    expect(snapshot.totalTokenCount).toBe(43);
    expect(snapshot.inputTextTokens).toBe(7);
    expect(snapshot.inputAudioTokens).toBe(25);
    expect(snapshot.outputAudioTokens).toBe(11);
  });

  it("aggregates repeated AUDIO and TEXT modality entries", () => {
    const snapshot = createLiveUsageSnapshot({
      model: "gemini-live",
      voiceName: "Kore",
    });

    recordLiveUsageMetadata(snapshot, {
      promptTokensDetails: [
        { modality: "TEXT", tokenCount: 10 },
        { modality: "MODALITY_TEXT", tokenCount: 5 },
        { modality: "AUDIO", tokenCount: 20 },
        { modality: "MODALITY_AUDIO", tokenCount: 30 },
      ],
      responseTokensDetails: [
        { modality: "TEXT", tokenCount: 4 },
        { modality: "AUDIO", tokenCount: 9 },
      ],
    });

    expect(snapshot.inputTextTokens).toBe(15);
    expect(snapshot.inputAudioTokens).toBe(50);
    expect(snapshot.outputTextTokens).toBe(4);
    expect(snapshot.outputAudioTokens).toBe(9);
  });

  it("records client audio counters without storing audio content", () => {
    const snapshot = createLiveUsageSnapshot({
      model: "gemini-live",
      voiceName: "Kore",
    });

    expect(recordClientAudioChunk(snapshot, 3200)).toBe(true);
    expect(recordClientAudioChunk(snapshot, 1600)).toBe(true);

    expect(snapshot.clientAudioChunkCount).toBe(2);
    expect(snapshot.clientAudioBytes).toBe(4800);
    expect(snapshot.clientAudioDurationMs).toBe(150);
    expect(JSON.stringify(snapshot)).not.toContain("base64");
  });

  it("ignores invalid or missing usage safely", () => {
    const snapshot = createLiveUsageSnapshot({
      model: "gemini-live",
      voiceName: "Kore",
    });

    expect(recordLiveUsageMetadata(snapshot, null)).toBe(false);
    expect(recordLiveUsageMetadata(snapshot, "not metadata")).toBe(false);
    expect(recordLiveUsageMetadata(snapshot, { foo: "bar" })).toBe(false);

    expect(snapshot.usageEventCount).toBe(0);
    expect(snapshot.rawLastUsageJson).toBeNull();
  });

  it("normalizes serialized snapshots from API payloads", () => {
    const snapshot = normalizeLiveUsageSnapshot({
      model: "gemini-live",
      voiceName: "Kore",
      turnCoverage: "TURN_INCLUDES_ONLY_ACTIVITY",
      usageEventCount: 1,
      inputAudioTokens: 20,
      clientAudioBytes: 3200,
      clientAudioDurationMs: 100,
    });

    expect(snapshot).toMatchObject({
      model: "gemini-live",
      voiceName: "Kore",
      turnCoverage: "TURN_INCLUDES_ONLY_ACTIVITY",
      usageEventCount: 1,
      inputAudioTokens: 20,
      clientAudioBytes: 3200,
      clientAudioDurationMs: 100,
    });
  });
});
