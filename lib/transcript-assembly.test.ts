import { describe, expect, it } from "vitest";
import {
  mergeLiveTranscriptText,
  normalizeFinalTranscriptText,
  upsertTranscriptMessage,
  type TranscriptMessage,
} from "./transcript-assembly";

let nextId = 0;

function createMessage(text: string, isUser: boolean): TranscriptMessage {
  nextId += 1;

  return {
    id: `message-${nextId}`,
    text,
    isUser,
    isStreaming: true,
  };
}

function mergeChunks(chunks: string[]) {
  return chunks.reduce(
    (merged, chunk) => mergeLiveTranscriptText(merged, chunk),
    "",
  );
}

describe("live transcript assembly", () => {
  it("joins contraction and conservative ASR word fragments", () => {
    expect(mergeChunks(["I", "'ve", "been", "wat", "chi", "ng"])).toBe(
      "I've been watching",
    );
  });

  it("normalizes split favorite and keeps punctuation attached", () => {
    expect(
      mergeChunks(["What", "is", "my", "fa", "vorite", "drink", "?"]),
    ).toBe("What is my favorite drink?");
  });

  it("normalizes split ending and wild", () => {
    expect(mergeChunks(["The", "endi", "ng", "was", "wi", "ld", "."])).toBe(
      "The ending was wild.",
    );
  });

  it("uses full-prefix replacement when Gemini revises a partial transcript", () => {
    expect(mergeLiveTranscriptText("I like run", "I like running")).toBe(
      "I like running",
    );
  });

  it("attaches punctuation without adding a space", () => {
    expect(mergeLiveTranscriptText("wild", ".")).toBe("wild.");
  });

  it("does not duplicate repeated transcript deltas", () => {
    const once = mergeLiveTranscriptText("I've been watching", "watching");
    const twice = mergeLiveTranscriptText(once, "watching");

    expect(twice).toBe("I've been watching");
  });

  it("does not guess specific proper nouns from several-like ASR output", () => {
    expect(
      normalizeFinalTranscriptText(
        "I 've been wat chi ng se ver al la tely . The endi ng was wi ld .",
      ),
    ).toBe("I've been watching several lately. The ending was wild.");
  });

  it("normalizes additional conservative split words without guessing titles", () => {
    expect(
      normalizeFinalTranscriptText(
        "Do you rem ember I watched se veral day s la ter?",
      ),
    ).toBe("Do you remember I watched several days later?");
    expect(normalizeFinalTranscriptText("several")).toBe("several");
    expect(normalizeFinalTranscriptText("se veral")).toBe("several");
  });
});

describe("transcript message lifecycle", () => {
  it("merges late input transcription back into the previous user message", () => {
    const messages: TranscriptMessage[] = [
      {
        id: "user-1",
        text: "I've been watching",
        isUser: true,
        isStreaming: false,
      },
      {
        id: "agent-1",
        text: "Oh wow",
        isUser: false,
        isStreaming: true,
      },
    ];

    const next = upsertTranscriptMessage(messages, "se ver al la tely", true, {
      createMessage,
      mergeIntoPreviousUser: true,
    });

    expect(next).toHaveLength(2);
    expect(next[0].text).toBe("I've been watching several lately");
    expect(next[1].isStreaming).toBe(true);
  });

  it("creates a new user message after barge-in", () => {
    const messages: TranscriptMessage[] = [
      {
        id: "user-1",
        text: "Tell me more",
        isUser: true,
        isStreaming: false,
      },
      {
        id: "agent-1",
        text: "Sure",
        isUser: false,
        isStreaming: true,
      },
    ];

    const next = upsertTranscriptMessage(messages, "Actually wait", true, {
      createMessage,
      forceNewTurn: true,
    });

    expect(next).toHaveLength(3);
    expect(next[1]).toMatchObject({
      text: "Sure",
      isUser: false,
      isStreaming: false,
    });
    expect(next[2]).toMatchObject({
      text: "Actually wait",
      isUser: true,
      isStreaming: true,
    });
  });
});
