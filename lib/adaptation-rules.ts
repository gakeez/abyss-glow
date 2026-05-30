import { isHardFactLikeText, isMemoryProbeText } from "./memory-facts";

export type ErrorPatternCategory = "grammar" | "lexical" | "fluency" | "pragmatic";
export type StyleSignalType =
  | "correction_density"
  | "correction_preference"
  | "initiative_level"
  | "humor_tolerance"
  | "warmth_level"
  | "response_length";
export type StyleSignalEvidenceMode = "explicit_user" | "behavioral";
export type AdaptationStatus = "candidate" | "active" | "archived" | "deleted" | "blocked";

export type AdaptationTranscriptTurn = {
  speaker: "user" | "agent";
  text: string;
};

export type ErrorPatternCandidate = {
  patternKey: string;
  category: ErrorPatternCategory;
  description: string;
  badExample: string | null;
  goodExample: string | null;
  explanation: string | null;
  evidenceQuotes: string[];
  occurrenceCount: number;
  severity: number;
  confidence: number;
  sourceSpeaker: "user" | "agent" | null;
};

export type StyleSignalCandidate = {
  signalKey: string;
  signalType: StyleSignalType;
  summary: string;
  valueText: string | null;
  valueNum: number | null;
  evidenceQuote: string;
  confidence: number;
  evidenceMode: StyleSignalEvidenceMode;
  sourceSpeaker: "user" | "agent" | null;
};

export type AdaptationExtractionResult = {
  errorPatterns: ErrorPatternCandidate[];
  styleSignals: StyleSignalCandidate[];
};

export type AdaptationRejection = {
  kind: "error_pattern" | "style_signal";
  candidate: ErrorPatternCandidate | StyleSignalCandidate;
  reason: string;
};

export type ErrorPatternMergeSnapshot = {
  description: string;
  badExample: string | null;
  goodExample: string | null;
  explanation: string | null;
  evidenceQuote: string;
  confidence: number;
  severity: number;
  occurrenceCount: number;
  sourceCount: number;
  status: AdaptationStatus;
};

export type StyleSignalMergeSnapshot = {
  summary: string;
  valueText: string | null;
  valueNum: number | null;
  evidenceQuote: string;
  confidence: number;
  sourceCount: number;
  status: AdaptationStatus;
};

export type RecastErrorPattern = {
  category: ErrorPatternCategory;
  description: string;
  goodExample: string | null;
};

export type RecastErrorPatternCandidate = RecastErrorPattern & {
  confidence: number;
  sourceCount: number;
  occurrenceCount: number;
  severity: number;
  lastSeenAt: number;
  status: AdaptationStatus;
};

export type PromptStyleAdaptationSignalType = Extract<
  StyleSignalType,
  "correction_density" | "correction_preference"
>;
export type PromptCorrectionDirection = "lower" | "higher";
export type PromptStyleAdaptationSignal = {
  signalType: PromptStyleAdaptationSignalType;
  direction: PromptCorrectionDirection;
};
export type PromptStyleAdaptationSignalCandidate = {
  signalType: StyleSignalType;
  valueText: string | null;
  valueNum: number | null;
  confidence: number;
  sourceCount: number;
  lastSeenAt: number;
  status: AdaptationStatus;
  evidenceMode: StyleSignalEvidenceMode;
};

const ERROR_PATTERN_CATEGORIES = new Set<ErrorPatternCategory>([
  "grammar",
  "lexical",
  "fluency",
  "pragmatic",
]);
const STYLE_SIGNAL_TYPES = new Set<StyleSignalType>([
  "correction_density",
  "correction_preference",
  "initiative_level",
  "humor_tolerance",
  "warmth_level",
  "response_length",
]);
const STYLE_SIGNAL_EVIDENCE_MODES = new Set<StyleSignalEvidenceMode>([
  "explicit_user",
  "behavioral",
]);
const PROMPT_STYLE_SIGNAL_TYPES = new Set<PromptStyleAdaptationSignalType>([
  "correction_density",
  "correction_preference",
]);
const MIN_ERROR_PATTERN_CONFIDENCE = 0.72;
const MIN_ACTIVE_ERROR_PATTERN_CONFIDENCE = 0.82;
const MIN_EXPLICIT_STYLE_CONFIDENCE = 0.8;
const MIN_BEHAVIORAL_STYLE_CONFIDENCE = 0.74;
const MIN_ACTIVE_BEHAVIORAL_STYLE_CONFIDENCE = 0.8;
const MAX_KEY_CHARS = 80;
const MAX_DESCRIPTION_CHARS = 260;
const MAX_EXAMPLE_CHARS = 180;
const MAX_EXPLANATION_CHARS = 260;
const MAX_EVIDENCE_CHARS = 220;
const MAX_STYLE_SUMMARY_CHARS = 220;
const MAX_STYLE_VALUE_CHARS = 120;
const RECAST_COUNT_CAP = 4;
const RECAST_RECENCY_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

const FILLER_TEXTS = new Set([
  "ah",
  "hm",
  "hmm",
  "i see",
  "left",
  "maybe",
  "no",
  "not sure",
  "o kay",
  "oh",
  "ok",
  "okay",
  "right",
  "uh",
  "um",
  "yeah",
  "yes",
]);

const HIGH_SENSITIVITY_PATTERN =
  /\b(password|passcode|secret|api key|credit card|ssn|social security|diagnosis|medication|medical record|exact address|bank account|lawsuit|confession|sexual)\b/i;

export function parseAdaptationExtractionResponse(
  value: string | undefined,
): AdaptationExtractionResult {
  if (!value?.trim()) {
    return { errorPatterns: [], styleSignals: [] };
  }

  try {
    const parsed = JSON.parse(stripJsonCodeFence(value)) as unknown;

    return {
      errorPatterns: getRawArray(parsed, "error_patterns", "errorPatterns")
        .map(parseErrorPatternCandidate)
        .filter((candidate): candidate is ErrorPatternCandidate => Boolean(candidate)),
      styleSignals: getRawArray(parsed, "style_signals", "styleSignals")
        .map(parseStyleSignalCandidate)
        .filter((candidate): candidate is StyleSignalCandidate => Boolean(candidate)),
    };
  } catch {
    return { errorPatterns: [], styleSignals: [] };
  }
}

export function extractHeuristicAdaptationCandidates(
  userTexts: string[],
): AdaptationExtractionResult {
  const pastBaseGoEvidence = userTexts
    .filter((text) => isPastTimeBaseGoPattern(text))
    .slice(0, 6);

  if (!pastBaseGoEvidence.length) {
    return { errorPatterns: [], styleSignals: [] };
  }

  return {
    errorPatterns: [
      {
        patternKey: "pattern_past_tense_base_go",
        category: "grammar",
        description:
          "The user uses 'go' instead of the past-tense form when talking about past events.",
        badExample: pastBaseGoEvidence[0],
        goodExample: "Use 'went' when talking about a completed past event.",
        explanation:
          "Past time markers like yesterday or last week usually need the past-tense verb form.",
        evidenceQuotes: pastBaseGoEvidence,
        occurrenceCount: pastBaseGoEvidence.length,
        severity: 0.55,
        confidence: 0.84,
        sourceSpeaker: "user",
      },
    ],
    styleSignals: [],
  };
}

export function screenAdaptationCandidates({
  errorPatterns,
  styleSignals,
  transcriptTurns,
}: {
  errorPatterns: ErrorPatternCandidate[];
  styleSignals: StyleSignalCandidate[];
  transcriptTurns: AdaptationTranscriptTurn[];
}) {
  const acceptedErrorPatterns: ErrorPatternCandidate[] = [];
  const acceptedStyleSignals: StyleSignalCandidate[] = [];
  const rejected: AdaptationRejection[] = [];
  const userTexts = transcriptTurns
    .filter((turn) => turn.speaker === "user")
    .map((turn) => normalizeEvidenceText(turn.text))
    .filter(Boolean);

  for (const candidate of dedupeErrorPatternCandidates(errorPatterns)) {
    const reason = getErrorPatternRejectionReason(candidate, userTexts);

    if (reason) {
      rejected.push({ kind: "error_pattern", candidate, reason });
      continue;
    }

    acceptedErrorPatterns.push(candidate);
  }

  for (const candidate of dedupeStyleSignalCandidates(styleSignals)) {
    const reason = getStyleSignalRejectionReason(candidate, userTexts);

    if (reason) {
      rejected.push({ kind: "style_signal", candidate, reason });
      continue;
    }

    acceptedStyleSignals.push(candidate);
  }

  return {
    acceptedErrorPatterns,
    acceptedStyleSignals,
    rejected,
  };
}

export function mergeErrorPatternSnapshot({
  existing,
  candidate,
}: {
  existing: ErrorPatternMergeSnapshot;
  candidate: ErrorPatternCandidate;
}): ErrorPatternMergeSnapshot {
  const sourceCount = existing.sourceCount + 1;
  const occurrenceCount = existing.occurrenceCount + candidate.occurrenceCount;
  const confidence = Math.max(existing.confidence, candidate.confidence);
  const status = getErrorPatternStatus({
    candidate,
    sourceCount,
    occurrenceCount,
    confidence,
  });
  const shouldUseCandidateText = candidate.confidence >= existing.confidence;

  return {
    description: shouldUseCandidateText ? candidate.description : existing.description,
    badExample: shouldUseCandidateText ? candidate.badExample : existing.badExample,
    goodExample: shouldUseCandidateText ? candidate.goodExample : existing.goodExample,
    explanation: shouldUseCandidateText ? candidate.explanation : existing.explanation,
    evidenceQuote: candidate.evidenceQuotes[0] ?? existing.evidenceQuote,
    confidence,
    severity: Math.max(existing.severity, candidate.severity),
    occurrenceCount,
    sourceCount,
    status,
  };
}

export function makeErrorPatternSnapshot(
  candidate: ErrorPatternCandidate,
): ErrorPatternMergeSnapshot {
  return {
    description: candidate.description,
    badExample: candidate.badExample,
    goodExample: candidate.goodExample,
    explanation: candidate.explanation,
    evidenceQuote: candidate.evidenceQuotes[0] ?? "",
    confidence: candidate.confidence,
    severity: candidate.severity,
    occurrenceCount: candidate.occurrenceCount,
    sourceCount: 1,
    status: getErrorPatternStatus({
      candidate,
      sourceCount: 1,
      occurrenceCount: candidate.occurrenceCount,
      confidence: candidate.confidence,
    }),
  };
}

export function mergeStyleSignalSnapshot({
  existing,
  candidate,
}: {
  existing: StyleSignalMergeSnapshot;
  candidate: StyleSignalCandidate;
}): StyleSignalMergeSnapshot {
  const sourceCount = existing.sourceCount + 1;
  const confidence = Math.max(existing.confidence, candidate.confidence);
  const shouldUseCandidateText = candidate.confidence >= existing.confidence;
  const valueNum =
    typeof existing.valueNum === "number" && typeof candidate.valueNum === "number"
      ? clamp01(
          (existing.valueNum * existing.sourceCount + candidate.valueNum) /
            sourceCount,
        )
      : candidate.valueNum ?? existing.valueNum;

  return {
    summary: shouldUseCandidateText ? candidate.summary : existing.summary,
    valueText: shouldUseCandidateText
      ? candidate.valueText
      : existing.valueText ?? candidate.valueText,
    valueNum,
    evidenceQuote: candidate.evidenceQuote,
    confidence,
    sourceCount,
    status: getStyleSignalStatus({
      candidate,
      sourceCount,
      confidence,
    }),
  };
}

export function makeStyleSignalSnapshot(
  candidate: StyleSignalCandidate,
): StyleSignalMergeSnapshot {
  return {
    summary: candidate.summary,
    valueText: candidate.valueText,
    valueNum: candidate.valueNum,
    evidenceQuote: candidate.evidenceQuote,
    confidence: candidate.confidence,
    sourceCount: 1,
    status: getStyleSignalStatus({
      candidate,
      sourceCount: 1,
      confidence: candidate.confidence,
    }),
  };
}

export function normalizeAdaptationKey(value: string, prefix: string) {
  const slug = slugify(value).slice(0, MAX_KEY_CHARS);

  if (!slug) {
    return `${prefix}_unknown`;
  }

  return slug.startsWith(`${prefix}_`) ? slug : `${prefix}_${slug}`;
}

export function scoreRecastErrorPatternCandidate(
  pattern: RecastErrorPatternCandidate,
  now = Date.now(),
) {
  if (pattern.status !== "active" || !pattern.description.trim()) {
    return Number.NEGATIVE_INFINITY;
  }

  const sourceScore = capCountForRecastScore(pattern.sourceCount);
  const occurrenceScore = capCountForRecastScore(pattern.occurrenceCount);
  const recencyBoost = getRecastRecencyBoost(pattern.lastSeenAt, now);

  return (
    0.4 * clamp01(pattern.confidence) +
    0.25 * sourceScore +
    0.2 * occurrenceScore +
    0.1 * clamp01(pattern.severity) +
    0.05 * recencyBoost
  );
}

export function selectTopRecastErrorPatterns(
  patterns: RecastErrorPatternCandidate[],
  limit = 1,
  now = Date.now(),
): RecastErrorPattern[] {
  if (limit <= 0) {
    return [];
  }

  return patterns
    .map((pattern) => ({
      pattern,
      score: scoreRecastErrorPatternCandidate(pattern, now),
    }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      if (right.pattern.lastSeenAt !== left.pattern.lastSeenAt) {
        return right.pattern.lastSeenAt - left.pattern.lastSeenAt;
      }

      return left.pattern.description.localeCompare(right.pattern.description);
    })
    .slice(0, limit)
    .map(({ pattern }) => ({
      category: pattern.category,
      description: pattern.description.trim(),
      goodExample: cleanPromptExample(pattern.goodExample),
    }));
}

export function selectTopPromptStyleAdaptationSignals(
  signals: PromptStyleAdaptationSignalCandidate[],
  limit = 1,
): PromptStyleAdaptationSignal[] {
  if (limit <= 0) {
    return [];
  }

  return signals
    .map((signal) => ({
      signal,
      direction: getPromptCorrectionDirection(signal.valueText, signal.valueNum),
    }))
    .filter(
      (
        item,
      ): item is {
        signal: PromptStyleAdaptationSignalCandidate & {
          signalType: PromptStyleAdaptationSignalType;
        };
        direction: PromptCorrectionDirection;
      } =>
        item.signal.status === "active" &&
        item.signal.evidenceMode === "explicit_user" &&
        isPromptStyleSignalType(item.signal.signalType) &&
        item.direction !== null,
    )
    .sort((left, right) => {
      if (right.signal.confidence !== left.signal.confidence) {
        return right.signal.confidence - left.signal.confidence;
      }

      if (right.signal.sourceCount !== left.signal.sourceCount) {
        return right.signal.sourceCount - left.signal.sourceCount;
      }

      if (right.signal.lastSeenAt !== left.signal.lastSeenAt) {
        return right.signal.lastSeenAt - left.signal.lastSeenAt;
      }

      return left.signal.signalType.localeCompare(right.signal.signalType);
    })
    .slice(0, limit)
    .map(({ signal, direction }) => ({
      signalType: signal.signalType,
      direction,
    }));
}

function getErrorPatternStatus({
  candidate,
  sourceCount,
  occurrenceCount,
  confidence,
}: {
  candidate: ErrorPatternCandidate;
  sourceCount: number;
  occurrenceCount: number;
  confidence: number;
}): AdaptationStatus {
  if (
    confidence >= MIN_ACTIVE_ERROR_PATTERN_CONFIDENCE &&
    (candidate.occurrenceCount >= 2 || occurrenceCount >= 2 || sourceCount >= 2)
  ) {
    return "active";
  }

  return "candidate";
}

function capCountForRecastScore(value: number) {
  return Math.min(Math.max(value, 0), RECAST_COUNT_CAP) / RECAST_COUNT_CAP;
}

function getRecastRecencyBoost(lastSeenAt: number, now: number) {
  if (!Number.isFinite(lastSeenAt) || lastSeenAt <= 0) {
    return 0;
  }

  const ageMs = Math.max(0, now - lastSeenAt);

  return clamp01(1 - ageMs / RECAST_RECENCY_WINDOW_MS);
}

function cleanPromptExample(value: string | null) {
  const cleaned = value?.replace(/\s+/g, " ").trim() ?? "";

  return cleaned ? cleaned.slice(0, MAX_EXAMPLE_CHARS) : null;
}

function isPromptStyleSignalType(
  value: StyleSignalType,
): value is PromptStyleAdaptationSignalType {
  return PROMPT_STYLE_SIGNAL_TYPES.has(value as PromptStyleAdaptationSignalType);
}

function getPromptCorrectionDirection(
  valueText: string | null,
  valueNum: number | null,
): PromptCorrectionDirection | null {
  const normalized = valueText?.toLowerCase().replace(/[_-]+/g, " ").trim() ?? "";

  if (/\b(lower|less|fewer|light|lighter|minimal|minimize|reduce|reduced)\b/.test(normalized)) {
    return "lower";
  }

  if (/\b(higher|more|direct|stricter|strict|increase|increased|frequent)\b/.test(normalized)) {
    return "higher";
  }

  if (typeof valueNum === "number" && Number.isFinite(valueNum)) {
    if (valueNum <= 0.45) {
      return "lower";
    }

    if (valueNum >= 0.55) {
      return "higher";
    }
  }

  return null;
}

function getStyleSignalStatus({
  candidate,
  sourceCount,
  confidence,
}: {
  candidate: StyleSignalCandidate;
  sourceCount: number;
  confidence: number;
}): AdaptationStatus {
  if (
    candidate.evidenceMode === "explicit_user" &&
    confidence >= MIN_EXPLICIT_STYLE_CONFIDENCE
  ) {
    return "active";
  }

  if (
    candidate.evidenceMode === "behavioral" &&
    confidence >= MIN_ACTIVE_BEHAVIORAL_STYLE_CONFIDENCE &&
    sourceCount >= 2
  ) {
    return "active";
  }

  return "candidate";
}

function getErrorPatternRejectionReason(
  candidate: ErrorPatternCandidate,
  normalizedUserTexts: string[],
) {
  if (candidate.confidence < MIN_ERROR_PATTERN_CONFIDENCE) {
    return "low_confidence";
  }

  if (candidate.sourceSpeaker && candidate.sourceSpeaker !== "user") {
    return "agent_only_evidence";
  }

  if (!candidate.evidenceQuotes.length) {
    return "missing_evidence";
  }

  if (
    candidate.evidenceQuotes.some(
      (quote) =>
        isMemoryProbeText(quote) ||
        isHardFactLikeText(quote) ||
        isFillerText(quote),
    )
  ) {
    return "invalid_evidence";
  }

  if (
    [candidate.description, candidate.badExample, candidate.goodExample, ...candidate.evidenceQuotes]
      .filter((text): text is string => Boolean(text))
      .some((text) => HIGH_SENSITIVITY_PATTERN.test(text))
  ) {
    return "high_sensitivity";
  }

  if (
    !candidate.evidenceQuotes.every((quote) =>
      isEvidenceInUserTexts(quote, normalizedUserTexts),
    )
  ) {
    return "evidence_not_user_backed";
  }

  return null;
}

function getStyleSignalRejectionReason(
  candidate: StyleSignalCandidate,
  normalizedUserTexts: string[],
) {
  const minConfidence =
    candidate.evidenceMode === "explicit_user"
      ? MIN_EXPLICIT_STYLE_CONFIDENCE
      : MIN_BEHAVIORAL_STYLE_CONFIDENCE;

  if (candidate.confidence < minConfidence) {
    return "low_confidence";
  }

  if (candidate.sourceSpeaker && candidate.sourceSpeaker !== "user") {
    return "agent_only_evidence";
  }

  if (
    isMemoryProbeText(candidate.evidenceQuote) ||
    isHardFactLikeText(candidate.evidenceQuote)
  ) {
    return "invalid_evidence";
  }

  if (isFillerText(candidate.evidenceQuote)) {
    return "asr_filler";
  }

  if (
    [candidate.summary, candidate.valueText, candidate.evidenceQuote]
      .filter((text): text is string => Boolean(text))
      .some((text) => HIGH_SENSITIVITY_PATTERN.test(text))
  ) {
    return "high_sensitivity";
  }

  if (!isEvidenceInUserTexts(candidate.evidenceQuote, normalizedUserTexts)) {
    return "evidence_not_user_backed";
  }

  return null;
}

function parseErrorPatternCandidate(raw: unknown): ErrorPatternCandidate | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const category = readString(record.category).toLowerCase() as ErrorPatternCategory;

  if (!ERROR_PATTERN_CATEGORIES.has(category)) {
    return null;
  }

  const description = cleanRequiredString(record.description, MAX_DESCRIPTION_CHARS);
  const evidenceQuotes = readStringArray(
    record.evidence_quotes ?? record.evidenceQuotes ?? record.evidence_quote,
    MAX_EVIDENCE_CHARS,
  );

  if (!description || !evidenceQuotes.length) {
    return null;
  }

  const patternKey = normalizeAdaptationKey(
    cleanOptionalString(record.pattern_key ?? record.patternKey) ??
      `${category} ${description}`,
    "pattern",
  );
  const sourceSpeaker = readSourceSpeaker(record.source_speaker ?? record.sourceSpeaker);

  return {
    patternKey,
    category,
    description,
    badExample: cleanOptionalString(record.bad_example ?? record.badExample),
    goodExample: cleanOptionalString(record.good_example ?? record.goodExample),
    explanation: cleanOptionalString(record.explanation, MAX_EXPLANATION_CHARS),
    evidenceQuotes,
    occurrenceCount: clampInteger(Number(record.occurrence_count ?? record.occurrenceCount), 1, 20),
    severity: clamp01(Number(record.severity ?? 0.5)),
    confidence: clamp01(Number(record.confidence)),
    sourceSpeaker,
  };
}

function parseStyleSignalCandidate(raw: unknown): StyleSignalCandidate | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const signalType = readString(
    record.signal_type ?? record.signalType,
  ).toLowerCase() as StyleSignalType;

  if (!STYLE_SIGNAL_TYPES.has(signalType)) {
    return null;
  }

  const summary = cleanRequiredString(record.summary, MAX_STYLE_SUMMARY_CHARS);
  const evidenceQuote = cleanRequiredString(
    record.evidence_quote ?? record.evidenceQuote,
    MAX_EVIDENCE_CHARS,
  );

  if (!summary || !evidenceQuote) {
    return null;
  }

  const evidenceMode = STYLE_SIGNAL_EVIDENCE_MODES.has(
    readString(record.evidence_mode ?? record.evidenceMode).toLowerCase() as StyleSignalEvidenceMode,
  )
    ? (readString(
        record.evidence_mode ?? record.evidenceMode,
      ).toLowerCase() as StyleSignalEvidenceMode)
    : "behavioral";
  const signalKey = normalizeAdaptationKey(
    cleanOptionalString(record.signal_key ?? record.signalKey) ??
      `${signalType} ${summary}`,
    "signal",
  );
  const rawValueNum = record.value_num ?? record.valueNum;
  const valueNum =
    typeof rawValueNum === "number" && Number.isFinite(rawValueNum)
      ? clamp01(rawValueNum)
      : null;

  return {
    signalKey,
    signalType,
    summary,
    valueText: cleanOptionalString(record.value_text ?? record.valueText, MAX_STYLE_VALUE_CHARS),
    valueNum,
    evidenceQuote,
    confidence: clamp01(Number(record.confidence)),
    evidenceMode,
    sourceSpeaker: readSourceSpeaker(record.source_speaker ?? record.sourceSpeaker),
  };
}

function dedupeErrorPatternCandidates(candidates: ErrorPatternCandidate[]) {
  const byKey = new Map<string, ErrorPatternCandidate>();

  for (const candidate of candidates) {
    const existing = byKey.get(candidate.patternKey);

    if (!existing || candidate.confidence > existing.confidence) {
      byKey.set(candidate.patternKey, candidate);
    }
  }

  return Array.from(byKey.values());
}

function dedupeStyleSignalCandidates(candidates: StyleSignalCandidate[]) {
  const byKey = new Map<string, StyleSignalCandidate>();

  for (const candidate of candidates) {
    const existing = byKey.get(candidate.signalKey);

    if (!existing || candidate.confidence > existing.confidence) {
      byKey.set(candidate.signalKey, candidate);
    }
  }

  return Array.from(byKey.values());
}

function isEvidenceInUserTexts(value: string, normalizedUserTexts: string[]) {
  const evidence = normalizeEvidenceText(value);

  if (!evidence) {
    return false;
  }

  return normalizedUserTexts.some(
    (text) => text.includes(evidence) || evidence.includes(text),
  );
}

function isFillerText(value: string) {
  return FILLER_TEXTS.has(normalizeEvidenceText(value));
}

function normalizeEvidenceText(value: string) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPastTimeBaseGoPattern(value: string) {
  if (isMemoryProbeText(value) || isHardFactLikeText(value) || isFillerText(value)) {
    return false;
  }

  const text = normalizeHeuristicText(value);
  const hasPastCue =
    /\b(?:yesterday|last\s+(?:night|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this\s+morning|(?:one|two|three|\d+)\s+(?:days?|weeks?|months?|years?)\s+ago)\b/.test(
      text,
    );

  return hasPastCue && /\bi\s+go(?:\s+to\b|\s+\w+|$)/.test(text);
}

function normalizeHeuristicText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]/gu, " ")
    .replace(/\bye\s+ster\s+day\b/g, "yesterday")
    .replace(/\bla\s+st\b/g, "last")
    .replace(/\bwal\s+k\b/g, "walk")
    .replace(/\s+/g, " ")
    .trim();
}

function stripJsonCodeFence(value: string) {
  const trimmed = value.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function getRawArray(parsed: unknown, snakeKey: string, camelKey: string) {
  if (!parsed || typeof parsed !== "object") {
    return [];
  }

  const record = parsed as Record<string, unknown>;
  const value = record[snakeKey] ?? record[camelKey];
  return Array.isArray(value) ? value : [];
}

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function cleanRequiredString(value: unknown, maxLength: number) {
  return readString(value).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanOptionalString(value: unknown, maxLength = MAX_EXAMPLE_CHARS) {
  const clean = cleanRequiredString(value, maxLength);
  return clean || null;
}

function readStringArray(value: unknown, maxLength: number) {
  const rawValues = Array.isArray(value) ? value : [value];

  return rawValues
    .map((item) => cleanRequiredString(item, maxLength))
    .filter(Boolean)
    .slice(0, 6);
}

function readSourceSpeaker(value: unknown) {
  const speaker = readString(value).toLowerCase();

  if (speaker === "user" || speaker === "agent") {
    return speaker;
  }

  return null;
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");
}
