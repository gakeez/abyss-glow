import { isHardFactLikeText } from "./memory-facts";

export type SoftMemoryType = "profile" | "interest" | "episode" | "learning";
export type SoftMemorySensitivity = "none" | "low" | "high";
export type SoftMemoryEvidenceMode = "direct_user" | "contextual_confirmation";

export type VerifiedFactForSoftMemory = {
  label: string;
  value: string;
};

export type SoftMemoryTranscriptTurn = {
  speaker: "user" | "agent";
  text: string;
};

export type SoftMemoryCandidate = {
  memoryType: SoftMemoryType;
  slotKey: string;
  summary: string;
  valueText: string | null;
  evidenceQuote: string;
  confidence: number;
  sensitivity: SoftMemorySensitivity;
  ttlDays: number | null;
  sourceSpeaker: "user" | "agent" | null;
  category: string | null;
  evidenceMode?: SoftMemoryEvidenceMode;
};

export type SoftMemoryRejection = {
  candidate: SoftMemoryCandidate;
  reason: string;
};

export type SoftMemoryMergeSnapshot = {
  summary: string;
  valueText: string | null;
  confidence: number;
  sourceCount: number;
  expiresAt: number | null;
};

export type SoftContinuityMemory = {
  type: SoftMemoryType;
  summary: string;
};

const SOFT_MEMORY_TYPES = new Set<SoftMemoryType>([
  "profile",
  "interest",
  "episode",
  "learning",
]);
const SOFT_MEMORY_SENSITIVITIES = new Set<SoftMemorySensitivity>([
  "none",
  "low",
  "high",
]);
const MIN_AUTO_STORE_CONFIDENCE = 0.85;
const CONTEXTUAL_CONFIRMATION_CONFIDENCE_CAP = 0.86;
const MAX_SOFT_MEMORY_SUMMARY_CHARS = 240;
const MAX_SOFT_MEMORY_VALUE_CHARS = 120;
const MAX_EVIDENCE_QUOTE_CHARS = 220;
const CONTEXTUAL_MEMORY_TYPES = new Set<SoftMemoryType>(["interest", "episode"]);
const AGENT_ATTRIBUTED_SUMMARY_SUBJECT_PATTERN =
  /^(?:alex(?:\s+s)?|assistant(?:\s+s)?|agent(?:\s+s)?|the\s+assistant(?:\s+s)?|the\s+agent(?:\s+s)?)\b/;
const AGENT_ATTRIBUTED_SUMMARY_PREDICATE_PATTERN =
  /\b(?:likes?|liked|loves?|loved|enjoys?|enjoyed|prefers?|preferred|favo(?:u)?rite|preference|watches?|watched|watching|is\s+into|has|had|wants?|wanted|needs?|needed|thinks?|thought|feels?|felt)\b/;

const FILLER_TEXTS = new Set([
  "ah",
  "hello",
  "hm",
  "hmm",
  "i see",
  "left",
  "maybe",
  "no",
  "not sure",
  "o kay",
  "oh",
  "oh okay",
  "oh okay okay",
  "ok",
  "okay",
  "right",
  "uh",
  "um",
  "yeah",
  "yes",
]);

const SLOT_STOPWORDS_BY_TYPE: Record<SoftMemoryType, Set<string>> = {
  profile: new Set(["profile", "user", "the", "a", "an"]),
  interest: new Set([
    "interest",
    "likes",
    "like",
    "loves",
    "love",
    "enjoys",
    "enjoy",
    "the",
    "a",
    "an",
    "show",
    "series",
    "tv",
    "movie",
    "film",
    "book",
    "game",
    "topic",
  ]),
  episode: new Set(["episode", "recent", "event", "the", "a", "an"]),
  learning: new Set(["learning", "goal", "practice", "the", "a", "an"]),
};

export function parseSoftMemoryExtractionResponse(
  value: string | undefined,
): SoftMemoryCandidate[] {
  if (!value?.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(stripJsonCodeFence(value)) as unknown;
    const rawCandidates = getRawCandidateArray(parsed);

    return rawCandidates
      .map(parseSoftMemoryCandidate)
      .filter((candidate): candidate is SoftMemoryCandidate => Boolean(candidate));
  } catch {
    return [];
  }
}

export function extractHeuristicSoftMemoryCandidates(
  userTexts: string[],
): SoftMemoryCandidate[] {
  const candidates: SoftMemoryCandidate[] = [];
  let hasGenericRecentShowEnding = false;

  for (const text of userTexts) {
    const normalized = normalizeAsrSplitText(text);

    if (isMemoryProbeText(normalized) || isFillerText(normalized)) {
      continue;
    }

    const watchingMatch = normalized.match(
      /\bi\s*(?:'ve|have)\s+been\s+watching\s+(.{2,80}?)\s+lately\b/i,
    );
    const genericWatchingMatch = /\bi\s*(?:'ve|have)\s+been\s+watching\s+lately\b/i.test(
      normalized,
    );
    const endingWasWild = /\bthe\s+ending\s+was\s+wild\b/i.test(normalized);

    if (watchingMatch && endingWasWild) {
      const rawTitle = cleanWatchedTitle(watchingMatch[1]);
      const watchedThing = rawTitle ?? "a show";
      const slotKey = rawTitle
        ? makeRecentShowEndingSlotKey(rawTitle)
        : "episode_recent_show_ending_wild";

      candidates.push({
        memoryType: "episode",
        slotKey,
        summary: `The user has been watching ${watchedThing} lately and thought the ending was wild.`,
        valueText: watchedThing,
        evidenceQuote: text,
        confidence: 0.87,
        sensitivity: "none",
        ttlDays: 30,
        sourceSpeaker: "user",
        category: "media",
      });

      if (!rawTitle) {
        hasGenericRecentShowEnding = true;
      }
      continue;
    }

    if (genericWatchingMatch && endingWasWild) {
      candidates.push(makeRecentShowEndingCandidate(text));
      hasGenericRecentShowEnding = true;
      continue;
    }

    if (hasGenericRecentShowEnding) {
      const clarifiedTitle = extractClarifiedWatchedTitle(text);

      if (clarifiedTitle) {
        candidates.push({
          memoryType: "episode",
          slotKey: makeRecentShowEndingSlotKey(clarifiedTitle),
          summary: `The user clarified that the show they were watching was ${clarifiedTitle} after discussing a wild ending.`,
          valueText: clarifiedTitle,
          evidenceQuote: text,
          confidence: 0.86,
          sensitivity: "none",
          ttlDays: 30,
          sourceSpeaker: "user",
          category: "media",
        });
      }
    }
  }

  const hasSpecificShowEnding = candidates.some(
    (candidate) =>
      candidate.memoryType === "episode" &&
      candidate.slotKey !== "episode_recent_show_ending_wild" &&
      candidate.slotKey.startsWith("episode_recent_") &&
      candidate.slotKey.endsWith("_ending"),
  );
  const filteredCandidates = hasSpecificShowEnding
    ? candidates.filter(
        (candidate) => candidate.slotKey !== "episode_recent_show_ending_wild",
      )
    : candidates;

  return dedupeSoftMemoryCandidates(filteredCandidates);
}

export function screenSoftMemoryCandidates({
  candidates,
  userTexts,
  transcriptTurns = [],
  verifiedFacts = [],
  tombstoneKeys = new Set<string>(),
}: {
  candidates: SoftMemoryCandidate[];
  userTexts: string[];
  transcriptTurns?: SoftMemoryTranscriptTurn[];
  verifiedFacts?: VerifiedFactForSoftMemory[];
  tombstoneKeys?: Set<string>;
}) {
  const accepted: SoftMemoryCandidate[] = [];
  const rejected: SoftMemoryRejection[] = [];
  const normalizedUserTexts = userTexts.map(normalizeEvidenceText).filter(Boolean);

  for (const candidate of candidates) {
    const reason = getSoftMemoryRejectionReason(
      candidate,
      normalizedUserTexts,
      verifiedFacts,
      tombstoneKeys,
    );

    if (reason) {
      rejected.push({ candidate, reason });
      continue;
    }

    const evidenceResult = applySoftMemoryEvidenceMode(candidate, transcriptTurns);

    if (evidenceResult.reason) {
      rejected.push({ candidate, reason: evidenceResult.reason });
      continue;
    }

    const summaryResult = applySoftMemorySummaryGrounding(
      evidenceResult.candidate,
    );

    if (summaryResult.reason) {
      rejected.push({ candidate, reason: summaryResult.reason });
      continue;
    }

    accepted.push(summaryResult.candidate);
  }

  return { accepted, rejected };
}

export function dedupeSoftMemoryCandidates(
  candidates: SoftMemoryCandidate[],
): SoftMemoryCandidate[] {
  const byKey = new Map<string, SoftMemoryCandidate>();

  for (const candidate of candidates) {
    const key = makeTombstoneKey(candidate.memoryType, candidate.slotKey);
    const existing = byKey.get(key);

    if (!existing || candidate.confidence > existing.confidence) {
      byKey.set(key, candidate);
    }
  }

  return Array.from(byKey.values());
}

export function normalizeSoftMemorySlot(
  memoryType: SoftMemoryType,
  rawSlotOrValue: string,
) {
  const normalizedType = SOFT_MEMORY_TYPES.has(memoryType) ? memoryType : "episode";
  const stopwords = SLOT_STOPWORDS_BY_TYPE[normalizedType];
  const typePrefix = `${normalizedType}_`;
  const raw = rawSlotOrValue.toLowerCase().replace(/_/g, " ").trim();
  const withoutTypePrefix = raw.startsWith(typePrefix.replace("_", " "))
    ? raw.slice(typePrefix.length).trim()
    : raw;
  const words =
    withoutTypePrefix
      .replace(/[’']/g, "")
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/-/g, " ")
      .split(/\s+/)
      .map((word) => word.trim())
      .filter(Boolean) ?? [];

  while (words.length > 1 && stopwords.has(words[0])) {
    words.shift();
  }

  const key = words
    .filter((word) => !stopwords.has(word) || words.length === 1)
    .slice(0, 8)
    .join("_");

  return key ? `${normalizedType}_${key}` : `${normalizedType}_unknown`;
}

export function makeTombstoneKey(memoryType: SoftMemoryType, slotKey: string) {
  return `${memoryType}:${slotKey}`;
}

export function mergeSoftMemorySnapshot({
  existing,
  candidate,
  candidateExpiresAt,
}: {
  existing: SoftMemoryMergeSnapshot;
  candidate: SoftMemoryCandidate;
  candidateExpiresAt: number | null;
}): SoftMemoryMergeSnapshot {
  return {
    summary:
      candidate.confidence >= existing.confidence
        ? candidate.summary
        : existing.summary,
    valueText: candidate.valueText ?? existing.valueText,
    confidence: Math.max(existing.confidence, candidate.confidence),
    sourceCount: existing.sourceCount + 1,
    expiresAt: candidateExpiresAt ?? existing.expiresAt,
  };
}

export function buildSoftMemoryInstruction(memories: SoftContinuityMemory[]) {
  const memoryLines = memories
    .filter(
      (memory) =>
        SOFT_MEMORY_TYPES.has(memory.type) &&
        memory.summary.trim() &&
        !isUnsafeSoftMemorySummary(memory.summary),
    )
    .slice(0, 5)
    .map((memory) => `- ${memory.summary.trim()}`);

  if (!memoryLines.length) {
    return "";
  }

  return `Soft continuity context for natural conversation:
${memoryLines.join("\n")}

Rules for soft continuity:
- Use these only to make the conversation feel less cold-started.
- Do not use this section to answer direct questions about the user's facts, favorites, name, goals, or preferences; direct fact questions must use verified facts only.
- After the user speaks, you may naturally callback to at most one item if it fits the moment.
- Do not list these items, quote evidence, or mention memory, records, profile, database, or stored context.
- If the user corrects or contradicts any item, accept the user's current words as true.`;
}

export function isMemoryProbeText(value: string) {
  const text = normalizeFactLikeText(value).toLowerCase();

  return (
    text.includes("?") ||
    /\bwhat\s+(?:is|was|are|were)\s+my\s+(?:favorite|favourite)\b/.test(text) ||
    /\bdo\s+you\s+remember\b/.test(text) ||
    /\bremember\s+me\b/.test(text) ||
    /\bwhat\s+did\s+i\s+tell\s+you\b/.test(text) ||
    /\bwhat\s+do\s+you\s+know\s+about\s+me\b/.test(text)
  );
}

export function isUnsafeSoftMemorySummary(value: string | null | undefined) {
  return isAgentAttributedSoftMemorySummary(value ?? "");
}

function stripJsonCodeFence(value: string) {
  const trimmed = value.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function getRawCandidateArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (!parsed || typeof parsed !== "object") {
    return [];
  }

  const record = parsed as Record<string, unknown>;
  return Array.isArray(record.memories) ? record.memories : [];
}

function parseSoftMemoryCandidate(raw: unknown): SoftMemoryCandidate | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const rawMemoryType = readString(record.memory_type ?? record.memoryType)
    .toLowerCase()
    .trim();

  if (!SOFT_MEMORY_TYPES.has(rawMemoryType as SoftMemoryType)) {
    return null;
  }

  const memoryType = rawMemoryType as SoftMemoryType;
  const valueText = cleanOptionalString(record.value_text ?? record.valueText);
  const rawSlotKey = cleanOptionalString(record.slot_key ?? record.slotKey);
  const summary = cleanRequiredString(record.summary, MAX_SOFT_MEMORY_SUMMARY_CHARS);
  const evidenceQuote = cleanRequiredString(
    record.evidence_quote ?? record.evidenceQuote,
    MAX_EVIDENCE_QUOTE_CHARS,
  );
  const confidence = clampConfidence(record.confidence);
  const rawSensitivity = readString(record.sensitivity).toLowerCase().trim();
  const sensitivity = SOFT_MEMORY_SENSITIVITIES.has(
    rawSensitivity as SoftMemorySensitivity,
  )
    ? (rawSensitivity as SoftMemorySensitivity)
    : "low";
  const sourceSpeaker = parseSourceSpeaker(record.source_speaker ?? record.sourceSpeaker);
  const evidenceMode = parseEvidenceMode(record.evidence_mode ?? record.evidenceMode);
  const ttlDays = parseTtlDays(record.ttl_days ?? record.ttlDays);
  const category = cleanOptionalString(record.category);

  if (!summary || !evidenceQuote) {
    return null;
  }

  return {
    memoryType,
    slotKey: normalizeSoftMemorySlot(
      memoryType,
      rawSlotKey ?? valueText ?? summary,
    ),
    summary,
    valueText: valueText?.slice(0, MAX_SOFT_MEMORY_VALUE_CHARS) ?? null,
    evidenceQuote,
    confidence,
    sensitivity,
    ttlDays,
    sourceSpeaker,
    category,
    ...(evidenceMode ? { evidenceMode } : {}),
  };
}

function getSoftMemoryRejectionReason(
  candidate: SoftMemoryCandidate,
  normalizedUserTexts: string[],
  verifiedFacts: VerifiedFactForSoftMemory[],
  tombstoneKeys: Set<string>,
) {
  if (candidate.confidence < MIN_AUTO_STORE_CONFIDENCE) {
    return "low_confidence";
  }

  if (candidate.sensitivity === "high") {
    return "high_sensitivity";
  }

  if (candidate.sourceSpeaker && candidate.sourceSpeaker !== "user") {
    return "agent_only_evidence";
  }

  if (isMemoryProbeText(candidate.evidenceQuote)) {
    return "memory_probe";
  }

  if (isFillerText(candidate.evidenceQuote)) {
    return "asr_filler";
  }

  if (!hasUserEvidence(candidate.evidenceQuote, normalizedUserTexts)) {
    return "missing_user_evidence";
  }

  if (
    isHardFactLikeText(candidate.evidenceQuote) ||
    duplicatesVerifiedFact(candidate, verifiedFacts)
  ) {
    return "hard_fact_duplicate";
  }

  if (tombstoneKeys.has(makeTombstoneKey(candidate.memoryType, candidate.slotKey))) {
    return "tombstoned";
  }

  return null;
}

function duplicatesVerifiedFact(
  candidate: SoftMemoryCandidate,
  verifiedFacts: VerifiedFactForSoftMemory[],
) {
  if (!verifiedFacts.length) {
    return false;
  }

  const candidateText = normalizeEvidenceText(
    [
      candidate.slotKey.replace(/_/g, " "),
      candidate.summary,
      candidate.valueText ?? "",
      candidate.evidenceQuote,
    ].join(" "),
  );

  return verifiedFacts.some((fact) => {
    const label = normalizeEvidenceText(fact.label);
    const value = normalizeEvidenceText(fact.value);

    return (
      label.length >= 3 &&
      value.length >= 2 &&
      candidateText.includes(label) &&
      candidateText.includes(value)
    );
  });
}

function hasUserEvidence(evidenceQuote: string, normalizedUserTexts: string[]) {
  const quote = normalizeEvidenceText(evidenceQuote);

  if (!quote || quote.length < 4) {
    return false;
  }

  return normalizedUserTexts.some(
    (userText) => userText.includes(quote) || quote.includes(userText),
  );
}

function applySoftMemoryEvidenceMode(
  candidate: SoftMemoryCandidate,
  transcriptTurns: SoftMemoryTranscriptTurn[],
): { candidate: SoftMemoryCandidate; reason: string | null } {
  if (hasDirectCandidateEntityEvidence(candidate)) {
    return {
      candidate: { ...candidate, evidenceMode: "direct_user" },
      reason: null,
    };
  }

  if (!CONTEXTUAL_MEMORY_TYPES.has(candidate.memoryType)) {
    return {
      candidate: { ...candidate, evidenceMode: "direct_user" },
      reason: null,
    };
  }

  if (hasContextualConfirmation(candidate, transcriptTurns)) {
    return {
      candidate: {
        ...candidate,
        confidence: Math.min(
          candidate.confidence,
          CONTEXTUAL_CONFIRMATION_CONFIDENCE_CAP,
        ),
        evidenceMode: "contextual_confirmation",
      },
      reason: null,
    };
  }

  return { candidate, reason: "unconfirmed_contextual_entity" };
}

function applySoftMemorySummaryGrounding(
  candidate: SoftMemoryCandidate,
): { candidate: SoftMemoryCandidate; reason: string | null } {
  if (!isAgentAttributedSoftMemorySummary(candidate.summary)) {
    return { candidate, reason: null };
  }

  if (candidate.evidenceMode === "contextual_confirmation") {
    const entity = getContextualConfirmationEntityDisplay(candidate);

    if (entity) {
      return {
        candidate: {
          ...candidate,
          summary: `The user confirmed they like ${entity}.`,
        },
        reason: null,
      };
    }
  }

  return { candidate, reason: "agent_attributed_summary" };
}

function isAgentAttributedSoftMemorySummary(value: string) {
  const text = normalizeEvidenceText(value);

  return (
    AGENT_ATTRIBUTED_SUMMARY_SUBJECT_PATTERN.test(text) &&
    AGENT_ATTRIBUTED_SUMMARY_PREDICATE_PATTERN.test(text)
  );
}

function getContextualConfirmationEntityDisplay(candidate: SoftMemoryCandidate) {
  const rawValues = [
    candidate.valueText,
    getSlotEntityPhrase(candidate.memoryType, candidate.slotKey),
  ];

  for (const rawValue of rawValues) {
    const entity = cleanContextualEntityDisplay(rawValue);

    if (entity) {
      return entity;
    }
  }

  return null;
}

function cleanContextualEntityDisplay(value: string | null) {
  const clean = value
    ?.replace(/\s+/g, " ")
    .replace(/^[\s"'“”]+|[\s"'“”.!?]+$/g, "")
    .trim();

  if (!clean) {
    return null;
  }

  const withoutMediaPrefix = clean
    .replace(/^(?:the\s+)?(?:tv\s+)?(?:show|series|movie|film|book|game)\s+/i, "")
    .trim();
  const display = withoutMediaPrefix || clean;

  if (!normalizeCandidateEntityPhrase(display)) {
    return null;
  }

  return display;
}

function hasDirectCandidateEntityEvidence(candidate: SoftMemoryCandidate) {
  const entityPhrases = getSpecificCandidateEntityPhrases(candidate);

  if (!entityPhrases.length) {
    return true;
  }

  const quote = normalizeEvidenceText(candidate.evidenceQuote);
  return entityPhrases.some((phrase) => normalizedTextIncludesPhrase(quote, phrase));
}

function hasContextualConfirmation(
  candidate: SoftMemoryCandidate,
  transcriptTurns: SoftMemoryTranscriptTurn[],
) {
  const entityPhrases = getSpecificCandidateEntityPhrases(candidate);

  if (!entityPhrases.length || !hasMeaningfulConfirmation(candidate.evidenceQuote)) {
    return false;
  }

  const quote = normalizeEvidenceText(candidate.evidenceQuote);

  for (let index = 0; index < transcriptTurns.length; index += 1) {
    const turn = transcriptTurns[index];

    if (
      turn.speaker !== "user" ||
      !turnMatchesEvidenceQuote(turn.text, quote)
    ) {
      continue;
    }

    const recentAgentContext = transcriptTurns
      .slice(Math.max(0, index - 3), index)
      .filter((contextTurn) => contextTurn.speaker === "agent")
      .map((contextTurn) => normalizeEvidenceText(contextTurn.text));

    if (
      recentAgentContext.some((agentText) =>
        entityPhrases.some((phrase) =>
          normalizedTextIncludesPhrase(agentText, phrase),
        ),
      )
    ) {
      return true;
    }
  }

  return false;
}

function turnMatchesEvidenceQuote(turnText: string, normalizedQuote: string) {
  const normalizedTurn = normalizeEvidenceText(turnText);

  return (
    normalizedTurn === normalizedQuote ||
    normalizedTurn.includes(normalizedQuote) ||
    normalizedQuote.includes(normalizedTurn)
  );
}

function hasMeaningfulConfirmation(value: string) {
  const text = normalizeEvidenceText(value);
  const words = text.split(/\s+/).filter(Boolean);

  if (words.length < 3) {
    return false;
  }

  return (
    /\b(?:yes|yeah|yep|right|exactly|correct|true)\b/.test(text) ||
    /\b(?:i|we)\s+(?:really\s+)?(?:like|liked|love|loved|enjoy|enjoyed)\s+(?:it|that|this)\b/.test(
      text,
    ) ||
    /\b(?:it|that|this)\s+(?:is|was|s)\s+(?:very\s+|really\s+|so\s+)?(?:good|great|amazing|wild|crazy|interesting)\b/.test(
      text,
    )
  );
}

function getSpecificCandidateEntityPhrases(candidate: SoftMemoryCandidate) {
  const phrases = [
    candidate.valueText,
    getSlotEntityPhrase(candidate.memoryType, candidate.slotKey),
  ];

  return Array.from(
    new Set(
      phrases
        .flatMap(getCandidateEntityPhraseVariants)
        .filter((phrase) => phrase),
    ),
  );
}

function getSlotEntityPhrase(memoryType: SoftMemoryType, slotKey: string) {
  const typePrefix = `${memoryType}_`;
  let phrase = slotKey.toLowerCase().startsWith(typePrefix)
    ? slotKey.slice(typePrefix.length)
    : slotKey;

  if (memoryType === "episode") {
    phrase = phrase
      .replace(/^recent_/, "")
      .replace(/_ending$/, "")
      .replace(/_ending_wild$/, "");
  }

  return phrase.replace(/_/g, " ");
}

function normalizeCandidateEntityPhrase(value: string | null) {
  const normalized = normalizeEvidenceText(value ?? "");

  if (
    !normalized ||
    normalized.length < 3 ||
    GENERIC_ENTITY_PHRASES.has(normalized)
  ) {
    return null;
  }

  return normalized;
}

function getCandidateEntityPhraseVariants(value: string | null) {
  const normalized = normalizeCandidateEntityPhrase(value);

  if (!normalized) {
    return [];
  }

  const withoutModifiers = normalized
    .split(/\s+/)
    .filter((word) => !ENTITY_MODIFIER_WORDS.has(word))
    .join(" ");

  return [normalized, normalizeCandidateEntityPhrase(withoutModifiers)].filter(
    (phrase): phrase is string => Boolean(phrase),
  );
}

function normalizedTextIncludesPhrase(text: string, phrase: string) {
  if (!text || !phrase) {
    return false;
  }

  return new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "i").test(text);
}

const GENERIC_ENTITY_PHRASES = new Set([
  "a show",
  "the show",
  "show",
  "series",
  "a series",
  "the series",
  "something",
  "some show",
  "recent show ending wild",
  "show ending wild",
  "favorite show",
  "favourite show",
]);

const ENTITY_MODIFIER_WORDS = new Set([
  "a",
  "an",
  "the",
  "tv",
  "show",
  "series",
  "movie",
  "film",
  "book",
  "game",
  "topic",
  "recent",
  "ending",
  "wild",
]);

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isFillerText(value: string) {
  const normalized = normalizeFactLikeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (FILLER_TEXTS.has(normalized)) {
    return true;
  }

  const words = normalized.split(" ").filter(Boolean);
  return words.length < 2 && normalized.length < 8;
}

function normalizeEvidenceText(value: string) {
  return normalizeFactLikeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeFactLikeText(value: string) {
  return value
    .replace(/[’]/g, "'")
    .replace(/\bfa\s+vorite\b/gi, "favorite")
    .replace(/\bfavou\s+rite\b/gi, "favourite")
    .replace(/\brem\s+ember\b/gi, "remember")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

function normalizeAsrSplitText(value: string) {
  return normalizeFactLikeText(value)
    .replace(/\bi\s*'\s*ve\b/gi, "I've")
    .replace(/\bwat\s+chi\s+ng\b/gi, "watching")
    .replace(/\bla\s+tely\b/gi, "lately")
    .replace(/\bla\s+ter\b/gi, "later")
    .replace(/\bday\s+s\b/gi, "days")
    .replace(/\bendi\s+ng\b/gi, "ending")
    .replace(/\bwi\s+ld\b/gi, "wild")
    .replace(/\bin\s+to\b/gi, "into")
    .replace(/\brem\s+ember\b/gi, "remember")
    .replace(/\bse\s+veral\b/gi, "several")
    .replace(/\bse\s+ver\s+al\b/gi, "several")
    .replace(/\bbas\s+ketball\b/gi, "basketball")
    .replace(/\s+/g, " ")
    .trim();
}

function makeRecentShowEndingCandidate(text: string): SoftMemoryCandidate {
  return {
    memoryType: "episode",
    slotKey: "episode_recent_show_ending_wild",
    summary: "The user recently talked about watching a show and thought the ending was wild.",
    valueText: "a show",
    evidenceQuote: text,
    confidence: 0.87,
    sensitivity: "none",
    ttlDays: 30,
    sourceSpeaker: "user",
    category: "media",
  };
}

function makeRecentShowEndingSlotKey(title: string) {
  const normalizedTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 8)
    .join("_");

  return normalizedTitle
    ? `episode_recent_${normalizedTitle}_ending`
    : "episode_recent_show_ending_wild";
}

function extractClarifiedWatchedTitle(value: string) {
  const clean = value
    .replace(/[“”]/g, "\"")
    .replace(/[’]/g, "'")
    .replace(/^[\s"']+|[\s"'.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean || isFillerText(clean) || isMemoryProbeText(clean)) {
    return null;
  }

  const explicitMatch = clean.match(
    /^(?:the\s+show\s+is|the\s+title\s+is|i\s+said|i\s+mean|it\s+is|it's|it\s+was|that\s+was)\s+(.{2,80})$/i,
  );
  const rawTitle = explicitMatch ? explicitMatch[1] : clean;
  const title = cleanWatchedTitle(rawTitle);

  if (!title) {
    return null;
  }

  if (explicitMatch) {
    return title;
  }

  if (
    title.split(" ").length <= 4 &&
    /\b[A-Z][a-z0-9'’-]{2,}\b/.test(value)
  ) {
    return title;
  }

  return null;
}

function cleanWatchedTitle(value: string) {
  const clean = value
    .replace(/[^a-z0-9\s'’-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean) {
    return null;
  }

  const normalized = clean.toLowerCase();
  if (
    normalized === "a show" ||
    normalized === "the show" ||
    normalized === "something" ||
    normalized === "some show" ||
    normalized === "se ver al" ||
    normalized === "several"
  ) {
    return null;
  }

  if (clean.split(" ").length > 6) {
    return null;
  }

  return clean;
}

function parseSourceSpeaker(value: unknown): "user" | "agent" | null {
  const speaker = readString(value).toLowerCase().trim();

  if (speaker === "user" || speaker === "agent") {
    return speaker;
  }

  return null;
}

function parseEvidenceMode(value: unknown): SoftMemoryEvidenceMode | null {
  const mode = readString(value).toLowerCase().trim();

  if (mode === "direct_user" || mode === "contextual_confirmation") {
    return mode;
  }

  return null;
}

function parseTtlDays(value: unknown) {
  if (value === null || value === undefined) {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }

  return Math.min(90, Math.round(numeric));
}

function clampConfidence(value: unknown) {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Math.min(1, Math.max(0, numeric));
}

function cleanRequiredString(value: unknown, maxLength: number) {
  return readString(value).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanOptionalString(value: unknown) {
  const clean = cleanRequiredString(value, MAX_SOFT_MEMORY_SUMMARY_CHARS);
  return clean || null;
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}
