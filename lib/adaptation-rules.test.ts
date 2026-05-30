import { describe, expect, it } from "vitest";
import {
  extractHeuristicAdaptationCandidates,
  makeErrorPatternSnapshot,
  makeStyleSignalSnapshot,
  mergeErrorPatternSnapshot,
  mergeStyleSignalSnapshot,
  parseAdaptationExtractionResponse,
  screenAdaptationCandidates,
  selectTopPromptStyleAdaptationSignals,
  selectTopRecastErrorPatterns,
  type ErrorPatternCandidate,
  type PromptStyleAdaptationSignalCandidate,
  type RecastErrorPatternCandidate,
  type StyleSignalCandidate,
} from "./adaptation-rules";
import {
  buildRecastErrorPatternInstruction,
  buildStyleAdaptationInstruction,
} from "./prompts";

function errorPattern(
  overrides: Partial<ErrorPatternCandidate> = {},
): ErrorPatternCandidate {
  return {
    patternKey: "pattern_past_tense_base_verb",
    category: "grammar",
    description: "The user often uses a base verb for past events.",
    badExample: "Yesterday I go to work.",
    goodExample: "Yesterday I went to work.",
    explanation: "Use past tense for completed past events.",
    evidenceQuotes: ["Yesterday I go to work."],
    occurrenceCount: 1,
    severity: 0.45,
    confidence: 0.83,
    sourceSpeaker: "user",
    ...overrides,
  };
}

function styleSignal(
  overrides: Partial<StyleSignalCandidate> = {},
): StyleSignalCandidate {
  return {
    signalKey: "signal_correction_density_lower",
    signalType: "correction_density",
    summary: "The user prefers fewer corrections during casual conversation.",
    valueText: "lower",
    valueNum: 0.25,
    evidenceQuote: "Please correct me less.",
    confidence: 0.86,
    evidenceMode: "explicit_user",
    sourceSpeaker: "user",
    ...overrides,
  };
}

function recastPattern(
  overrides: Partial<RecastErrorPatternCandidate> = {},
): RecastErrorPatternCandidate {
  return {
    category: "grammar",
    description: "The user often uses a base verb for completed past events.",
    goodExample: "Yesterday I went to work.",
    confidence: 0.84,
    sourceCount: 2,
    occurrenceCount: 2,
    severity: 0.45,
    lastSeenAt: Date.UTC(2026, 3, 29),
    status: "active",
    ...overrides,
  };
}

function promptStyleSignal(
  overrides: Partial<PromptStyleAdaptationSignalCandidate> = {},
): PromptStyleAdaptationSignalCandidate {
  return {
    signalType: "correction_density",
    valueText: "lower",
    valueNum: 0.25,
    confidence: 0.9,
    sourceCount: 1,
    lastSeenAt: Date.UTC(2026, 3, 29),
    status: "active",
    evidenceMode: "explicit_user",
    ...overrides,
  };
}

describe("adaptation extraction parsing", () => {
  it("parses fenced JSON and normalizes keys", () => {
    const parsed = parseAdaptationExtractionResponse(`\`\`\`json
{
  "error_patterns": [
    {
      "pattern_key": "past tense base verb",
      "category": "grammar",
      "description": "The user uses base verbs for past events.",
      "bad_example": "Yesterday I go to work.",
      "good_example": "Yesterday I went to work.",
      "explanation": "Use past tense for finished past events.",
      "evidence_quotes": ["Yesterday I go to work."],
      "occurrence_count": 1,
      "severity": 0.5,
      "confidence": 0.84,
      "source_speaker": "user"
    }
  ],
  "style_signals": [
    {
      "signal_key": "correction density lower",
      "signal_type": "correction_density",
      "summary": "The user wants fewer corrections.",
      "value_text": "lower",
      "value_num": 0.2,
      "evidence_quote": "Please correct me less.",
      "confidence": 0.9,
      "evidence_mode": "explicit_user",
      "source_speaker": "user"
    }
  ]
}
\`\`\``);

    expect(parsed.errorPatterns).toHaveLength(1);
    expect(parsed.errorPatterns[0].patternKey).toBe(
      "pattern_past_tense_base_verb",
    );
    expect(parsed.styleSignals).toHaveLength(1);
    expect(parsed.styleSignals[0].signalKey).toBe(
      "signal_correction_density_lower",
    );
    expect(parseAdaptationExtractionResponse("not json")).toEqual({
      errorPatterns: [],
      styleSignals: [],
    });
  });
});

describe("adaptation candidate screening", () => {
  it("accepts user-backed error patterns and explicit style signals", () => {
    const result = screenAdaptationCandidates({
      errorPatterns: [errorPattern()],
      styleSignals: [styleSignal()],
      transcriptTurns: [
        { speaker: "user", text: "Yesterday I go to work." },
        { speaker: "user", text: "Please correct me less." },
      ],
    });

    expect(result.acceptedErrorPatterns).toHaveLength(1);
    expect(result.acceptedStyleSignals).toHaveLength(1);
    expect(result.rejected).toHaveLength(0);
  });

  it("rejects weak or unsafe adaptation candidates", () => {
    const result = screenAdaptationCandidates({
      errorPatterns: [
        errorPattern({
          patternKey: "pattern_low_confidence",
          confidence: 0.71,
        }),
        errorPattern({
          patternKey: "pattern_agent_only",
          sourceSpeaker: "agent",
          evidenceQuotes: ["Yesterday I go to work."],
        }),
        errorPattern({
          patternKey: "pattern_memory_probe",
          evidenceQuotes: ["What is my favorite food?"],
          confidence: 0.9,
        }),
      ],
      styleSignals: [
        styleSignal({
          signalKey: "signal_bare_yes",
          evidenceQuote: "yes",
          confidence: 1,
        }),
        styleSignal({
          signalKey: "signal_low_confidence",
          evidenceQuote: "Please correct me less.",
          confidence: 0.79,
        }),
      ],
      transcriptTurns: [
        { speaker: "user", text: "Yesterday I go to work." },
        { speaker: "user", text: "What is my favorite food?" },
        { speaker: "user", text: "yes" },
        { speaker: "user", text: "Please correct me less." },
      ],
    });

    expect(result.acceptedErrorPatterns).toHaveLength(0);
    expect(result.acceptedStyleSignals).toHaveLength(0);
    expect(result.rejected.map((item) => item.reason)).toEqual([
      "low_confidence",
      "agent_only_evidence",
      "invalid_evidence",
      "asr_filler",
      "low_confidence",
    ]);
  });

  it("rejects model evidence that is not in a user turn", () => {
    const result = screenAdaptationCandidates({
      errorPatterns: [
        errorPattern({ evidenceQuotes: ["Yesterday I go to school."] }),
      ],
      styleSignals: [
        styleSignal({ evidenceQuote: "Please be much more direct." }),
      ],
      transcriptTurns: [
        { speaker: "user", text: "Yesterday I go to work." },
        { speaker: "agent", text: "Please be much more direct." },
      ],
    });

    expect(result.acceptedErrorPatterns).toHaveLength(0);
    expect(result.acceptedStyleSignals).toHaveLength(0);
    expect(result.rejected.map((item) => item.reason)).toEqual([
      "evidence_not_user_backed",
      "evidence_not_user_backed",
    ]);
  });
});

describe("adaptation heuristic fallback", () => {
  it("extracts a conservative past-tense candidate from ASR-split text", () => {
    const extracted = extractHeuristicAdaptationCandidates([
      "Ye ster day I go to wal k.",
      "La st week I go to San Hả i.",
    ]);

    expect(extracted.errorPatterns).toHaveLength(1);
    expect(extracted.errorPatterns[0]).toMatchObject({
      patternKey: "pattern_past_tense_base_go",
      occurrenceCount: 2,
      confidence: 0.84,
      sourceSpeaker: "user",
    });

    const screened = screenAdaptationCandidates({
      errorPatterns: extracted.errorPatterns,
      styleSignals: [],
      transcriptTurns: [
        { speaker: "user", text: "Ye ster day I go to wal k." },
        { speaker: "user", text: "La st week I go to San Hả i." },
      ],
    });

    expect(screened.acceptedErrorPatterns).toHaveLength(1);
    expect(screened.acceptedErrorPatterns[0].evidenceQuotes).toEqual([
      "Ye ster day I go to wal k.",
      "La st week I go to San Hả i.",
    ]);
  });

  it("does not extract present-tense habits as past-tense errors", () => {
    const extracted = extractHeuristicAdaptationCandidates([
      "I go to work every day.",
      "Maybe I go later.",
    ]);

    expect(extracted.errorPatterns).toEqual([]);
    expect(extracted.styleSignals).toEqual([]);
  });
});

describe("adaptation promotion and merge", () => {
  it("keeps a single error slip as a candidate", () => {
    const snapshot = makeErrorPatternSnapshot(errorPattern({ occurrenceCount: 1 }));

    expect(snapshot.status).toBe("candidate");
    expect(snapshot.sourceCount).toBe(1);
  });

  it("promotes repeated error patterns to active", () => {
    const merged = mergeErrorPatternSnapshot({
      existing: makeErrorPatternSnapshot(errorPattern({ occurrenceCount: 1 })),
      candidate: errorPattern({
        occurrenceCount: 1,
        evidenceQuotes: ["Last week I go to Shanghai."],
      }),
    });

    expect(merged.status).toBe("active");
    expect(merged.occurrenceCount).toBe(2);
    expect(merged.sourceCount).toBe(2);
  });

  it("activates explicit style preferences immediately", () => {
    const snapshot = makeStyleSignalSnapshot(styleSignal());

    expect(snapshot.status).toBe("active");
  });

  it("keeps behavioral style signals as candidates until repeated", () => {
    const first = makeStyleSignalSnapshot(
      styleSignal({
        signalKey: "signal_humor_tolerance_high",
        signalType: "humor_tolerance",
        summary: "The user responds well to playful jokes.",
        valueText: "higher",
        valueNum: 0.75,
        evidenceQuote: "Haha, that is funny.",
        confidence: 0.82,
        evidenceMode: "behavioral",
      }),
    );
    const merged = mergeStyleSignalSnapshot({
      existing: first,
      candidate: styleSignal({
        signalKey: "signal_humor_tolerance_high",
        signalType: "humor_tolerance",
        summary: "The user responds well to playful jokes.",
        valueText: "higher",
        valueNum: 0.85,
        evidenceQuote: "That joke was good.",
        confidence: 0.84,
        evidenceMode: "behavioral",
      }),
    });

    expect(first.status).toBe("candidate");
    expect(merged.status).toBe("active");
    expect(merged.sourceCount).toBe(2);
    expect(merged.valueNum).toBeCloseTo(0.8);
  });
});

describe("recast error pattern injection", () => {
  const now = Date.UTC(2026, 3, 29);

  it("does not select candidate patterns for prompt injection", () => {
    expect(
      selectTopRecastErrorPatterns(
        [
          recastPattern({
            status: "candidate",
            confidence: 0.99,
            sourceCount: 4,
            occurrenceCount: 4,
          }),
        ],
        1,
        now,
      ),
    ).toEqual([]);
  });

  it("selects a single active pattern for prompt injection", () => {
    const selected = selectTopRecastErrorPatterns([recastPattern()], 1, now);

    expect(selected).toEqual([
      {
        category: "grammar",
        description: "The user often uses a base verb for completed past events.",
        goodExample: "Yesterday I went to work.",
      },
    ]);
  });

  it("uses the balanced score instead of only recency", () => {
    const selected = selectTopRecastErrorPatterns(
      [
        recastPattern({
          description: "Recent but weak pattern.",
          confidence: 0.83,
          sourceCount: 1,
          occurrenceCount: 1,
          severity: 0.2,
          lastSeenAt: now,
        }),
        recastPattern({
          description: "Older but strongly repeated pattern.",
          confidence: 0.9,
          sourceCount: 4,
          occurrenceCount: 4,
          severity: 0.7,
          lastSeenAt: now - 60 * 24 * 60 * 60 * 1000,
        }),
      ],
      1,
      now,
    );

    expect(selected[0].description).toBe("Older but strongly repeated pattern.");
  });

  it("builds a short recast-only prompt without internal evidence", () => {
    const prompt = buildRecastErrorPatternInstruction([
      {
        category: "grammar",
        description: "The user often uses a base verb for completed past events.",
        goodExample: "Yesterday I went to work.",
      },
      {
        category: "lexical",
        description: "This second item should not be included.",
        goodExample: "Second target.",
      },
    ]);

    expect(prompt).toContain("Subtle recast cue");
    expect(prompt).toContain(
      "The user often uses a base verb for completed past events.",
    );
    expect(prompt).toContain("Yesterday I went to work.");
    expect(prompt).toContain("first or second sentence");
    expect(prompt).toContain("not as an explanation");
    expect(prompt).not.toContain("This second item should not be included.");
    expect(prompt).not.toMatch(
      /Yesterday I go to work|evidence|bad example|memory|profile|database/i,
    );
  });

  it("does not build prompt text when no active pattern is available", () => {
    expect(buildRecastErrorPatternInstruction([])).toBe("");
  });
});

describe("style adaptation prompt injection", () => {
  const now = Date.UTC(2026, 3, 29);

  it("does not select candidate style signals for prompt injection", () => {
    expect(
      selectTopPromptStyleAdaptationSignals([
        promptStyleSignal({
          status: "candidate",
          confidence: 0.99,
          sourceCount: 4,
        }),
      ]),
    ).toEqual([]);
  });

  it("does not select behavioral style signals even when active", () => {
    expect(
      selectTopPromptStyleAdaptationSignals([
        promptStyleSignal({
          signalType: "humor_tolerance",
          valueText: "higher",
          status: "active",
          evidenceMode: "behavioral",
          confidence: 0.99,
          sourceCount: 4,
        }),
      ]),
    ).toEqual([]);
  });

  it("selects a single active explicit correction preference", () => {
    expect(selectTopPromptStyleAdaptationSignals([promptStyleSignal()])).toEqual([
      {
        signalType: "correction_density",
        direction: "lower",
      },
    ]);
  });

  it("uses confidence, source count, then recency for style prompt selection", () => {
    const selected = selectTopPromptStyleAdaptationSignals([
      promptStyleSignal({
        signalType: "correction_preference",
        valueText: "higher",
        confidence: 0.91,
        sourceCount: 1,
        lastSeenAt: now,
      }),
      promptStyleSignal({
        signalType: "correction_density",
        valueText: "lower",
        confidence: 0.94,
        sourceCount: 1,
        lastSeenAt: now - 30 * 24 * 60 * 60 * 1000,
      }),
      promptStyleSignal({
        signalType: "correction_preference",
        valueText: "lower",
        confidence: 0.94,
        sourceCount: 3,
        lastSeenAt: now - 60 * 24 * 60 * 60 * 1000,
      }),
    ]);

    expect(selected).toEqual([
      {
        signalType: "correction_preference",
        direction: "lower",
      },
    ]);
  });

  it("builds lower correction prompt text without internal details", () => {
    const prompt = buildStyleAdaptationInstruction([
      {
        signalType: "correction_density",
        direction: "lower",
      },
    ]);

    expect(prompt).toContain("lighter correction");
    expect(prompt).toContain("natural recasts");
    expect(prompt).not.toMatch(
      /Please correct me less|evidence|memory|profile|database|adaptation/i,
    );
  });

  it("builds higher correction prompt text without changing correction limits", () => {
    const prompt = buildStyleAdaptationInstruction([
      {
        signalType: "correction_preference",
        direction: "higher",
      },
    ]);

    expect(prompt).toContain("a bit more phrasing help");
    expect(prompt).toContain("existing correction limit");
    expect(prompt).not.toMatch(/evidence|memory|profile|database|adaptation/i);
  });

  it("does not build prompt text when no style signal is available", () => {
    expect(buildStyleAdaptationInstruction([])).toBe("");
  });
});
