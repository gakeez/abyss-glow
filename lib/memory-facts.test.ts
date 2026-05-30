import { describe, expect, it } from "vitest";
import {
  extractUserFactCandidates,
  filterUserFactCandidatesByTombstones,
  getInjectableSessionSummary,
  makeFactTombstoneKey,
  preferSttTranscriptRowsForFacts,
  sanitizeSessionSummary,
  shouldReviewUserFactCandidate,
} from "./memory-facts";

function row(text: string, sequence = 0) {
  return {
    sequence,
    speaker: "user" as const,
    text,
  };
}

describe("hard fact extraction", () => {
  it("prefers post-session STT rows for hard fact extraction", () => {
    const rows = preferSttTranscriptRowsForFacts(
      [
        {
          clientMessageId: "msg-1",
          sequence: 0,
          speaker: "user",
          text: "I am Geor ge.",
        },
      ],
      [
        {
          normalized_stt_text: "I am George.",
          sequence: 0,
          source_client_message_id: "msg-1",
          status: "ready",
        },
      ],
    );

    expect(rows[0]?.text).toBe("I am George.");
    expect(extractUserFactCandidates({ transcriptRows: rows })[0]).toMatchObject({
      factKey: "name",
      factValue: "George",
    });
  });

  it("stores cleaned split-word favorite facts when raw text supports them", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("Okay, my favorite food is hamburger.")],
      rawTranscriptRows: [row("Okay, my favorite fo od is hambu rger.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "hamburger",
        confidence: 0.95,
        sourceText: "Okay, my favorite food is hamburger.",
        action: "add",
      },
    ]);
  });

  it("keeps normal live transcript facts working", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite sport is running.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:sport",
        factLabel: "favorite sport",
        factValue: "running",
        confidence: 0.95,
        sourceText: "My favorite sport is running.",
        action: "add",
      },
    ]);
  });

  it("stores explicitly stated user names as hard facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My name is Steven.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "name",
        factLabel: "name",
        factValue: "Steven",
        confidence: 0.96,
        sourceText: "My name is Steven.",
        action: "replace",
      },
    ]);
  });

  it("stores onboarding names from I am phrasing", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("I am Stephen")],
    });

    expect(candidates).toEqual([
      {
        factKey: "name",
        factLabel: "name",
        factValue: "Stephen",
        confidence: 0.96,
        sourceText: "I am Stephen",
        action: "replace",
      },
    ]);
  });

  it("stores a Latin name from a Chinese introduction", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("我叫 Steven。")],
    });

    expect(candidates).toEqual([
      {
        factKey: "name",
        factLabel: "name",
        factValue: "Steven",
        confidence: 0.96,
        sourceText: "我叫 Steven。",
        action: "replace",
      },
    ]);
  });

  it("stores split Latin names from Chinese onboarding ASR", () => {
    expect(
      extractUserFactCandidates({
        transcriptRows: [row("我 叫 Ge orge")],
      }),
    ).toEqual([
      {
        factKey: "name",
        factLabel: "name",
        factValue: "George",
        confidence: 0.96,
        sourceText: "我 叫 Ge orge",
        action: "replace",
      },
    ]);

    expect(
      extractUserFactCandidates({
        transcriptRows: [row("I am Geor ge.")],
      })[0]?.factValue,
    ).toBe("George");
  });

  it("stores explicit target language preferences as replace facts", () => {
    expect(
      extractUserFactCandidates({
        transcriptRows: [row("我想学习西班牙语旅行。")],
      }),
    ).toEqual([
      {
        factKey: "target_language",
        factLabel: "target language",
        factValue: "Spanish",
        confidence: 0.94,
        sourceText: "我想学习西班牙语旅行。",
        action: "replace",
      },
    ]);

    expect(
      extractUserFactCandidates({
        transcriptRows: [row("I want to practice English for client calls.")],
      })[0],
    ).toMatchObject({
      factKey: "target_language",
      factValue: "English",
      action: "replace",
    });
  });

  it("stores target language from split STT text when raw text supports it", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("I want to learn Spanish.")],
      rawTranscriptRows: [row("I want to learn Spa nish.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "target_language",
        factLabel: "target language",
        factValue: "Spanish",
        confidence: 0.94,
        sourceText: "I want to learn Spanish.",
        action: "replace",
      },
    ]);
  });

  it("stores target language from spaced traditional Chinese ASR", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("我 想 學 習 英 語, 練 習 跟 客 戶 的 溝 通 。"),
      ],
    });

    expect(candidates).toEqual([
      expect.objectContaining({
        action: "replace",
        factKey: "target_language",
        factLabel: "target language",
        factValue: "English",
      }),
    ]);
  });

  it("stores target language from post-session STT instead of live text", () => {
    const sttPreferredRows = preferSttTranscriptRowsForFacts(
      [
        {
          clientMessageId: "msg-1",
          sequence: 0,
          speaker: "user",
          text: "我 想 學 習 英 語, 練 習 跟 客 戶 的 溝 通 。",
        },
      ],
      [
        {
          normalized_stt_text: "我 想 学 习 英 语, 练 习 跟 客 户 的 沟 通 。",
          sequence: 0,
          source_client_message_id: "msg-1",
          status: "ready",
        },
      ],
    );
    const candidates = extractUserFactCandidates({
      rawTranscriptRows: sttPreferredRows,
      transcriptRows: sttPreferredRows,
    });

    expect(sttPreferredRows[0]?.text).toBe(
      "我 想 学习 英语, 练习 跟 客 户 的 沟 通 。",
    );
    expect(candidates).toEqual([
      expect.objectContaining({
        action: "replace",
        factKey: "target_language",
        factValue: "English",
      }),
    ]);
  });

  it("does not store role-play target language mentions as hard facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        {
          sequence: 0,
          speaker: "agent" as const,
          text: "Let's role-play. Imagine you are at a hotel front desk.",
        },
        row("I want to learn Spanish here.", 1),
      ],
    });

    expect(candidates).toEqual([]);
  });

  it("stores a Chinese name from a Chinese introduction", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("我叫小明。")],
    });

    expect(candidates).toEqual([
      {
        factKey: "name",
        factLabel: "name",
        factValue: "小明",
        confidence: 0.96,
        sourceText: "我叫小明。",
        action: "replace",
      },
    ]);
  });

  it("does not store temporary nickname helper choices as hard facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("Call me Xiaoguang for now.", 0),
        row("先叫我小光吧。", 1),
      ],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store suggested Chinese temporary nicknames as hard facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("叫我小光。"), row("叫我星河。", 1)],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store a polished self-introduction as a hard fact", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row(
          "Hi, I work on technical SEO audits and site structure. I'm here to meet other SEO people and compare notes.",
        ),
      ],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store favorite-style role-play details as hard facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        {
          sequence: 0,
          speaker: "agent" as const,
          text: "Let's role-play. I will be the hotel front desk staff.",
        },
        row("My favorite room is the ocean view room.", 1),
      ],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store sensitive custom scenario labels as favorite facts", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite client is ACME Corp.")],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store memory probe questions", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("What is my favorite food?")],
    });

    expect(candidates).toEqual([]);
  });

  it("rejects cleaned facts when cleanup changes the value meaning", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite drink is tea.")],
      rawTranscriptRows: [row("My favorite drink is coffee.")],
    });

    expect(candidates).toEqual([]);
  });

  it("rejects cleaned facts when cleanup invents a proper noun", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite show is Severance.")],
      rawTranscriptRows: [row("My favorite show is several.")],
    });

    expect(candidates).toEqual([]);
  });

  it("does not store raw fallback facts with obvious split fragments", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("Okay, my favorite fo od is hambu rger.")],
    });

    expect(candidates).toEqual([]);
  });

  it("skips tombstoned fact values without blocking a new value", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("My favorite sport is running.", 0),
        row("My favorite food is hamburger.", 1),
      ],
    });
    const filtered = filterUserFactCandidatesByTombstones(
      candidates,
      new Set([makeFactTombstoneKey("favorite:sport", "Running!")]),
    );

    expect(filtered).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "hamburger",
        confidence: 0.95,
        sourceText: "My favorite food is hamburger.",
        action: "add",
      },
    ]);
  });

  it("keeps multiple values for the same favorite key", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("My favorite food is hamburger.", 0),
        row("My favorite food is sushi.", 1),
      ],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "hamburger",
        confidence: 0.95,
        sourceText: "My favorite food is hamburger.",
        action: "add",
      },
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "sushi",
        confidence: 0.95,
        sourceText: "My favorite food is sushi.",
        action: "add",
      },
    ]);
  });

  it("marks explicit now wording as a replacement", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite food is sushi now.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "sushi",
        confidence: 0.95,
        sourceText: "My favorite food is sushi now.",
        action: "replace",
      },
    ]);
  });

  it("extracts explicit removed favorite values", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("Hamburger is not my favorite food anymore.")],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "hamburger",
        confidence: 0.95,
        sourceText: "Hamburger is not my favorite food anymore.",
        action: "remove",
      },
    ]);
  });

  it("marks incomplete not values for review instead of rejecting them in extraction", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite food is not")],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "not",
        confidence: 0.95,
        sourceText: "My favorite food is not",
        action: "add",
      },
    ]);
    expect(shouldReviewUserFactCandidate(candidates[0])).toBe(true);
  });

  it("does not turn nearby split now wording into replacement", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("My favorite food is noodles.", 0),
        { sequence: 1, speaker: "agent" as const, text: "When did that change?" },
        row("No w I don' t like hamburger now.", 2),
      ],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "noodles",
        confidence: 0.95,
        sourceText: "My favorite food is noodles.",
        action: "add",
      },
    ]);
  });

  it("uses nearby favorite context for short answers", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [
        row("remember my favorite food", 0),
        { sequence: 1, speaker: "agent" as const, text: "What is it?" },
        row("is hamburger.", 2),
      ],
      rawTranscriptRows: [
        row("remember my favorite food", 0),
        { sequence: 1, speaker: "agent" as const, text: "What is it?" },
        row("is hambu rger.", 2),
      ],
    });

    expect(candidates).toEqual([
      {
        factKey: "favorite:food",
        factLabel: "favorite food",
        factValue: "hamburger",
        confidence: 0.88,
        sourceText: "remember my favorite food / is hamburger.",
        evidenceMode: "contextual_answer",
      },
    ]);
  });

  it("allows tombstoned values when the evidence is newer than the tombstone", () => {
    const candidates = extractUserFactCandidates({
      transcriptRows: [row("My favorite drink is tea.")],
    });
    const filtered = filterUserFactCandidatesByTombstones(
      candidates,
      new Map([[makeFactTombstoneKey("favorite:drink", "tea"), 1000]]),
      { evidenceCreatedAt: 2000 },
    );

    expect(filtered).toEqual(candidates);
  });
});

describe("session summary hard fact sanitizer", () => {
  it("removes favorite facts from summaries", () => {
    expect(
      sanitizeSessionSummary(
        "The user said their favorite food is hamburger. Continue naturally.",
      ),
    ).toBe("");
  });

  it("keeps ordinary continuity topics", () => {
    expect(
      sanitizeSessionSummary("The user discussed a wild show ending."),
    ).toBe("The user discussed a wild show ending.");
  });

  it("rejects obviously garbled injectable summaries", () => {
    expect(
      getInjectableSessionSummary(
        "with I go to the food was amazing; La st with I go to 傷 害, the food was ama zing..",
      ),
    ).toBe("");
  });

  it("keeps normal injectable continuity summaries", () => {
    expect(
      getInjectableSessionSummary(
        "The user talked about a recent dinner and said the food was amazing. Continue naturally from that topic.",
      ),
    ).toBe(
      "The user talked about a recent dinner and said the food was amazing.",
    );
  });
});
