import { describe, expect, it } from "vitest";
import {
  buildSoftMemoryInstruction,
  extractHeuristicSoftMemoryCandidates,
  isUnsafeSoftMemorySummary,
  makeTombstoneKey,
  mergeSoftMemorySnapshot,
  normalizeSoftMemorySlot,
  parseSoftMemoryExtractionResponse,
  screenSoftMemoryCandidates,
  type SoftMemoryCandidate,
} from "./memory-rules";

function candidate(overrides: Partial<SoftMemoryCandidate> = {}): SoftMemoryCandidate {
  return {
    memoryType: "interest",
    slotKey: "interest_severance",
    summary: "The user has been watching Severance and liked discussing the ending.",
    valueText: "Severance",
    evidenceQuote: "I've been watching Severance lately.",
    confidence: 0.9,
    sensitivity: "none",
    ttlDays: null,
    sourceSpeaker: "user",
    category: "tv",
    ...overrides,
  };
}

describe("soft memory extraction parsing", () => {
  it("parses fenced JSON and ignores invalid JSON safely", () => {
    const parsed = parseSoftMemoryExtractionResponse(`\`\`\`json
{
  "memories": [
    {
      "memory_type": "interest",
      "slot_key": "the show Severance",
      "summary": "The user has been watching Severance.",
      "value_text": "Severance",
      "evidence_quote": "I've been watching Severance lately.",
      "confidence": 0.91,
      "evidence_mode": "direct_user",
      "sensitivity": "none",
      "ttl_days": null,
      "source_speaker": "user",
      "category": "tv"
    }
  ]
}
\`\`\``);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].slotKey).toBe("interest_severance");
    expect(parsed[0].evidenceMode).toBe("direct_user");
    expect(parseSoftMemoryExtractionResponse("not json")).toEqual([]);
  });
});

describe("soft memory candidate screening", () => {
  const userTexts = ["I've been watching Severance lately. The ending was wild."];

  it("accepts high-confidence user-backed soft memories", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [candidate()],
      userTexts,
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({
      evidenceMode: "direct_user",
      confidence: 0.9,
    });
    expect(result.rejected).toHaveLength(0);
  });

  it("accepts contextual confirmation at capped confidence", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          evidenceQuote: "Yes, it is very good. I really like it.",
          confidence: 1,
        }),
      ],
      userTexts: ["Yes, it is very good. I really like it."],
      transcriptTurns: [
        {
          speaker: "agent",
          text: "Oh, Severance! I heard that one is crazy. Is it really that good?",
        },
        {
          speaker: "user",
          text: "Yes, it is very good. I really like it.",
        },
      ],
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({
      evidenceMode: "contextual_confirmation",
      confidence: 0.86,
    });
    expect(result.rejected).toHaveLength(0);
  });

  it("rewrites agent-attributed contextual confirmations as user-backed memories", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          summary: "Alex likes the TV show Severance.",
          evidenceQuote: "Yes, it is very good. I really like it.",
          confidence: 1,
        }),
      ],
      userTexts: ["Yes, it is very good. I really like it."],
      transcriptTurns: [
        {
          speaker: "agent",
          text: "Oh, Severance! I heard that one is crazy. Is it really that good?",
        },
        {
          speaker: "user",
          text: "Yes, it is very good. I really like it.",
        },
      ],
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({
      evidenceMode: "contextual_confirmation",
      confidence: 0.86,
      summary: "The user confirmed they like Severance.",
    });
    expect(result.rejected).toHaveLength(0);
  });

  it("matches direct evidence when model values include media descriptors", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          memoryType: "episode",
          slotKey: "episode_tv_show_severance",
          summary: "The user recently discussed the TV show Severance.",
          valueText: "TV show Severance",
          evidenceQuote: "I've been watching Severance lately.",
          confidence: 0.9,
        }),
      ],
      userTexts: ["I've been watching Severance lately."],
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({
      evidenceMode: "direct_user",
      confidence: 0.9,
    });
  });

  it("rejects direct hard facts as soft memories", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          slotKey: "interest_favorite_food",
          summary: "The user's favorite food is hamburger.",
          valueText: "hamburger",
          evidenceQuote: "Okay, my favorite food is hamburger.",
          confidence: 1,
          category: "food",
        }),
      ],
      userTexts: ["Okay, my favorite food is hamburger."],
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0].reason).toBe("hard_fact_duplicate");
  });

  it("rejects soft memories that duplicate verified facts", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          slotKey: "interest_favorite_food",
          summary: "The user's favorite food is hamburger.",
          valueText: "hamburger",
          evidenceQuote: "Hamburger is still the one.",
          confidence: 0.9,
          category: "food",
        }),
      ],
      userTexts: ["Hamburger is still the one."],
      verifiedFacts: [{ label: "favorite food", value: "hamburger" }],
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0].reason).toBe("hard_fact_duplicate");
  });

  it("rejects an agent-mentioned entity without meaningful confirmation", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          slotKey: "interest_basketball",
          summary: "The user is into basketball.",
          valueText: "basketball",
          evidenceQuote: "I don't know.",
          confidence: 0.9,
        }),
      ],
      userTexts: ["I don't know."],
      transcriptTurns: [
        { speaker: "agent", text: "Maybe you're into basketball." },
        { speaker: "user", text: "I don't know." },
      ],
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0].reason).toBe("unconfirmed_contextual_entity");
  });

  it("rejects a bare yes even when the agent mentioned an entity", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          evidenceQuote: "yes",
          confidence: 1,
        }),
      ],
      userTexts: ["yes"],
      transcriptTurns: [
        { speaker: "agent", text: "Was it Severance?" },
        { speaker: "user", text: "yes" },
      ],
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0].reason).toBe("asr_filler");
  });

  it("rejects unsafe or weak candidates", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [
        candidate({
          summary: "Alex likes the TV show Severance.",
          evidenceQuote: "I've been watching Severance lately.",
        }),
        candidate({ confidence: 0.84 }),
        candidate({ sensitivity: "high" }),
        candidate({
          evidenceQuote: "Maybe you're into basketball.",
          sourceSpeaker: "agent",
          slotKey: "interest_basketball",
          valueText: "basketball",
        }),
        candidate({
          evidenceQuote: "What is my favorite show?",
          slotKey: "interest_favorite_show",
          valueText: "favorite show",
        }),
        candidate({
          evidenceQuote: "left",
          slotKey: "interest_left",
          valueText: "left",
        }),
      ],
      userTexts,
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected.map((item) => item.reason)).toEqual([
      "agent_attributed_summary",
      "low_confidence",
      "high_sensitivity",
      "agent_only_evidence",
      "memory_probe",
      "asr_filler",
    ]);
  });

  it("rejects tombstoned memories", () => {
    const result = screenSoftMemoryCandidates({
      candidates: [candidate()],
      userTexts,
      tombstoneKeys: new Set([makeTombstoneKey("interest", "interest_severance")]),
    });

    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0].reason).toBe("tombstoned");
  });
});

describe("soft memory heuristic fallback", () => {
  it("extracts a low-risk episode from ASR-split watching text", () => {
    const userText =
      "I 've been wat chi ng se ver al la tely . The endi ng was wi ld .";
    const candidates = extractHeuristicSoftMemoryCandidates([userText]);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      memoryType: "episode",
      slotKey: "episode_recent_show_ending_wild",
      evidenceQuote: userText,
      valueText: "a show",
      sourceSpeaker: "user",
    });

    const screened = screenSoftMemoryCandidates({
      candidates,
      userTexts: [userText],
    });
    expect(screened.accepted).toHaveLength(1);
  });

  it("extracts a generic episode when the watched title is missing", () => {
    const userText = "I've been watching lately. The ending was wild.";
    const candidates = extractHeuristicSoftMemoryCandidates([userText]);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      memoryType: "episode",
      slotKey: "episode_recent_show_ending_wild",
      valueText: "a show",
      evidenceQuote: userText,
    });
    expect(candidates[0].summary).not.toContain("Severance");

    const screened = screenSoftMemoryCandidates({
      candidates,
      userTexts: [userText],
    });
    expect(screened.accepted).toHaveLength(1);
  });

  it("extracts a specific episode only after the user clarifies the title", () => {
    const userTexts = [
      "I've been watching lately. The ending was wild.",
      "Severance.",
    ];
    const candidates = extractHeuristicSoftMemoryCandidates(userTexts);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      memoryType: "episode",
      slotKey: "episode_recent_severance_ending",
      valueText: "Severance",
      evidenceQuote: "Severance.",
      sourceSpeaker: "user",
    });

    const screened = screenSoftMemoryCandidates({
      candidates,
      userTexts,
    });
    expect(screened.accepted).toHaveLength(1);
  });

  it("does not treat a bare yes as a clarified show title", () => {
    const candidates = extractHeuristicSoftMemoryCandidates([
      "I've been watching lately. The ending was wild.",
      "yes",
    ]);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      slotKey: "episode_recent_show_ending_wild",
      valueText: "a show",
    });
  });

  it("does not turn maybe-basketball pollution into a user interest", () => {
    const candidates = extractHeuristicSoftMemoryCandidates([
      "May be you are in to bas ketball.",
    ]);

    expect(candidates).toEqual([]);
  });
});

describe("soft memory normalization and merge", () => {
  it("normalizes equivalent show interest slots", () => {
    expect(normalizeSoftMemorySlot("interest", "Severance")).toBe(
      "interest_severance",
    );
    expect(normalizeSoftMemorySlot("interest", "the show Severance")).toBe(
      "interest_severance",
    );
    expect(normalizeSoftMemorySlot("interest", "interest_severance")).toBe(
      "interest_severance",
    );
  });

  it("merges repeats by increasing source count without lowering confidence", () => {
    const merged = mergeSoftMemorySnapshot({
      existing: {
        summary: "The user mentioned Severance.",
        valueText: "Severance",
        confidence: 0.92,
        sourceCount: 2,
        expiresAt: null,
      },
      candidate: candidate({ confidence: 0.88, summary: "Lower confidence update." }),
      candidateExpiresAt: 123,
    });

    expect(merged.sourceCount).toBe(3);
    expect(merged.confidence).toBe(0.92);
    expect(merged.summary).toBe("The user mentioned Severance.");
    expect(merged.expiresAt).toBe(123);
  });
});

describe("soft memory prompt packet", () => {
  it("keeps soft memories out of the verified facts block", () => {
    const instruction = buildSoftMemoryInstruction([
      {
        type: "interest",
        summary: "The user has been watching Severance.",
      },
    ]);

    expect(instruction).toContain("Soft continuity context");
    expect(instruction).toContain("direct fact questions must use verified facts only");
    expect(instruction).not.toContain("Verified facts about the user");
  });

  it("filters agent-attributed memories from prompt packets", () => {
    expect(isUnsafeSoftMemorySummary("Alex likes the TV show Severance.")).toBe(
      true,
    );

    const instruction = buildSoftMemoryInstruction([
      {
        type: "interest",
        summary: "Alex likes the TV show Severance.",
      },
      {
        type: "interest",
        summary: "The user has been watching Severance.",
      },
    ]);

    expect(instruction).toContain("The user has been watching Severance.");
    expect(instruction).not.toContain("Alex likes");
  });
});
