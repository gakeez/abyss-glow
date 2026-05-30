import { describe, expect, it } from "vitest";
import {
  parseTranscriptCleanupResponse,
  validateCleanedTranscript,
  type TranscriptCleanupSourceRow,
} from "./transcript-cleanup";

function sourceRows(
  overrides: Partial<TranscriptCleanupSourceRow>[] = [],
): TranscriptCleanupSourceRow[] {
  return overrides.map((override, index) => ({
    id: `chunk-${index}`,
    clientMessageId: `message-${index}`,
    sequence: index,
    speaker: "user",
    text: `raw ${index}`,
    ...override,
  }));
}

describe("transcript cleanup parsing", () => {
  it("parses fenced JSON cleanup chunks", () => {
    const parsed = parseTranscriptCleanupResponse(`\`\`\`json
{
  "chunks": [
    {
      "sequence": 0,
      "speaker": "user",
      "cleaned_text": "I've been watching lately."
    }
  ]
}
\`\`\``);

    expect(parsed).toEqual([
      {
        sequence: 0,
        speaker: "user",
        cleanedText: "I've been watching lately.",
      },
    ]);
  });

  it("returns an empty array for invalid JSON", () => {
    expect(parseTranscriptCleanupResponse("not json")).toEqual([]);
  });
});

describe("transcript cleanup validation", () => {
  it("rejects chunk count mismatches", () => {
    expect(() =>
      validateCleanedTranscript(
        sourceRows([{ text: "hello" }]),
        [],
      ),
    ).toThrow("chunk count mismatch");
  });

  it("rejects speaker or sequence changes", () => {
    expect(() =>
      validateCleanedTranscript(
        sourceRows([{ sequence: 0, speaker: "user", text: "hello" }]),
        [{ sequence: 1, speaker: "user", cleanedText: "hello" }],
      ),
    ).toThrow("sequence or speaker mismatch");

    expect(() =>
      validateCleanedTranscript(
        sourceRows([{ sequence: 0, speaker: "user", text: "hello" }]),
        [{ sequence: 0, speaker: "agent", cleanedText: "hello" }],
      ),
    ).toThrow("sequence or speaker mismatch");
  });

  it("accepts conservative cleanup for split words and punctuation", () => {
    const result = validateCleanedTranscript(
      sourceRows([
        {
          text: "I 've been wat chi ng lately . What is my fa vorite drink ?",
        },
      ]),
      [
        {
          sequence: 0,
          speaker: "user",
          cleanedText: "I've been watching lately. What is my favorite drink?",
        },
      ],
    );

    expect(result.warnings).toEqual([]);
    expect(result.rows[0]).toMatchObject({
      cleanedText: "I've been watching lately. What is my favorite drink?",
      changed: true,
    });
  });

  it("falls back when cleanup turns several into Severance", () => {
    const result = validateCleanedTranscript(
      sourceRows([
        {
          text: "I've been watching several lately. The ending was wild.",
        },
      ]),
      [
        {
          sequence: 0,
          speaker: "user",
          cleanedText: "I've been watching Severance lately. The ending was wild.",
        },
      ],
    );

    expect(result.rows[0]).toMatchObject({
      cleanedText: "I've been watching several lately. The ending was wild.",
      changed: false,
    });
    expect(result.warnings[0]).toContain("added proper nouns: Severance");
  });

  it("does not let a user turn borrow a title from an agent turn", () => {
    const result = validateCleanedTranscript(
      sourceRows([
        {
          sequence: 0,
          speaker: "user",
          text: "I've been watching lately. The ending was wild.",
        },
        {
          sequence: 1,
          speaker: "agent",
          text: "Ah, Severance?",
        },
      ]),
      [
        {
          sequence: 0,
          speaker: "user",
          cleanedText: "I've been watching Severance lately. The ending was wild.",
        },
        {
          sequence: 1,
          speaker: "agent",
          cleanedText: "Ah, Severance?",
        },
      ],
    );

    expect(result.rows[0]).toMatchObject({
      cleanedText: "I've been watching lately. The ending was wild.",
      changed: false,
    });
    expect(result.rows[1]).toMatchObject({
      cleanedText: "Ah, Severance?",
      changed: false,
    });
  });
});
