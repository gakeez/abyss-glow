export type FactTranscriptRow = {
  clientMessageId?: string;
  sequence: number;
  speaker: "user" | "agent";
  text: string;
};

export type FactSttTranscriptRow = {
  normalized_stt_text?: string | null;
  normalizedSttText?: string | null;
  sequence: number;
  source_client_message_id?: string | null;
  sourceClientMessageId?: string | null;
  status: string;
  stt_text?: string | null;
  sttText?: string | null;
};

export type UserFactCandidate = {
  factKey: string;
  factLabel: string;
  factValue: string;
  confidence: number;
  sourceText: string;
  action?: "add" | "replace" | "remove";
  evidenceMode?: "direct" | "contextual_answer";
};

const EXPLICIT_FAVORITE_FACT_PATTERN =
  /\bmy\s+(?:favorite|favourite)\s+([a-z][a-z0-9\s]{1,48}?)\s+(?:is|are|would be)\s+([^.!?]{2,120})/i;
const CHANGED_FAVORITE_FACT_PATTERN =
  /\bmy\s+(?:favorite|favourite)\s+([a-z][a-z0-9\s]{1,48}?)\s+(?:changed|has changed)\s+to\s+([^.!?]{2,120})/i;
const NEGATED_FAVORITE_LABEL_FIRST_PATTERN =
  /\bmy\s+(?:favorite|favourite)\s+([a-z][a-z0-9\s]{1,48}?)\s+(?:is|are)\s+not\s+([^.!?]{2,120})/i;
const NEGATED_FAVORITE_VALUE_FIRST_PATTERN =
  /\b([^.!?]{2,120}?)\s+(?:is|are)\s+not\s+my\s+(?:favorite|favourite)\s+([a-z][a-z0-9\s]{1,48}?)(?:\s+anymore|\s+any more|\s+now|[.!?]|$)/i;
const FAVORITE_CONTEXT_PATTERN =
  /\b(?:my|your)\s+(?:favorite|favourite)\s+([a-z][a-z0-9\s]{1,48}?)(?=\s*(?:[?.!,]|$|\bis\b|\bare\b|\bwas\b|\bwere\b|\bone\b|\byet\b|\beither\b|\bnow\b|\banymore\b|\bany\s+more\b))/i;
const EXPLICIT_NAME_FACT_PATTERNS = [
  /\bmy\s+name\s+is\s+([a-z][a-z'’-]{1,40}(?:\s+[a-z][a-z'’-]{1,40}){0,2})\b/i,
  /\bcall\s+me\s+([a-z][a-z'’-]{1,40}(?:\s+[a-z][a-z'’-]{1,40}){0,2})\b/i,
  /\bI(?:'|’)m\s+([A-Z][a-zA-Z'’-]{1,40}(?:\s+[a-zA-Z'’-]{1,40}){0,2})\b/,
  /\bI\s+am\s+([A-Z][a-zA-Z'’-]{1,40}(?:\s+[a-zA-Z'’-]{1,40}){0,2})\b/,
  /(?:我\s*叫|我的名字是|叫我)\s*([A-Za-z][A-Za-z'’ -]{1,80})/,
  /(?:我\s*叫|我的名字是|叫我)\s*([\u3400-\u9fff]{1,6})(?=[\s，。！？,.!?、]|$)/u,
];
const EXPLICIT_TARGET_LANGUAGE_FACT_PATTERNS = [
  /(?:我\s*)?(?:最近|今天|现在|目前)?\s*(?:想|想要|要|希望)?\s*(?:学|学习|學|學習|练|练习|練|練習)\s*(英语|英文|西班牙语|西语|法语|日语|韩语|德语|意大利语|葡萄牙语|中文|汉语|普通话|粤语)/u,
  /\bI\s+(?:want|wanna|would\s+like|hope)\s+to\s+(?:learn|practice|study|speak)\s+([a-z][a-z\s]{1,40})/i,
  /\bI(?:'|’)?m\s+(?:learning|practicing|studying)\s+([a-z][a-z\s]{1,40})/i,
  /\bcan\s+we\s+(?:learn|practice|study|speak)\s+([a-z][a-z\s]{1,40})/i,
];
const ROLE_PLAY_CONTEXT_PATTERN =
  /\b(?:role[-\s]?play|pretend|scene|scenario|imagine|i(?:'|’)ll be|i will be|as your|hotel|front desk|airport|station|interviewer|interview|client|customer|coworker|meeting|industry event|travel)\b/i;
const TEMPORARY_NICKNAME_SOURCE_PATTERN =
  /\b(?:for now|temporar(?:y|ily)|just for this session)\b|(?:先叫我|暂时|臨時|临时)/i;
const SENSITIVE_FACT_LABEL_PATTERN =
  /\b(?:client|customer|company|project|account|deal|revenue|salary|health|medical|political|financial)\b/i;
const SUMMARY_HARD_FACT_PATTERNS = [
  /\b(?:my|their|the\s+user(?:'s)?|user(?:'s)?)\s+(?:favorite|favourite)\s+[a-z0-9\s]{1,48}?\s+(?:is|are|would\s+be)\s+[^.!?;]{2,120}/i,
  /\b(?:my|their|the\s+user(?:'s)?|user(?:'s)?)\s+(?:name|goal)\s+(?:is|are|would\s+be)\s+[^.!?;]{2,120}/i,
  /\bthe\s+user\s+said\s+their\s+(?:favorite|favourite|name|goal)\b/i,
];
const GARBLED_SUMMARY_SCRIPT_PATTERN =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;
const GARBLED_SUMMARY_SPLIT_PATTERNS = [
  /\bfo\s+od\b/i,
  /\bhambu\s+rger\b/i,
  /\bama\s+zing\b/i,
  /\bla\s+st\b/i,
  /\bye\s+ster\s+day\b/i,
  /\bwat\s+chi\s+ng\b/i,
  /\bendi\s+ng\b/i,
  /\bse\s+ver\s+al\b/i,
  /\bbas\s+ketball\b/i,
  /\bin\s+to\b/i,
];
const LOW_INFORMATION_SUMMARY_WORDS = new Set([
  "a",
  "an",
  "and",
  "i",
  "it",
  "of",
  "the",
  "to",
  "user",
  "with",
]);

const QUESTIONABLE_FACT_VALUES = new Set([
  "left",
  "maybe",
  "no",
  "not",
  "not sure",
  "okay",
  "right",
  "yes",
]);
const REJECTED_NAME_FACT_VALUES = new Set([
  "alex",
  "happy",
  "hungry",
  "maybe",
  "no",
  "not",
  "okay",
  "right",
  "sure",
  "yes",
]);

const COMMON_SHORT_FACT_WORDS = new Set([
  "blue",
  "book",
  "cake",
  "city",
  "fish",
  "food",
  "game",
  "home",
  "milk",
  "pork",
  "rice",
  "show",
  "tea",
  "wine",
  "york",
]);

export function extractUserFactCandidates({
  transcriptRows,
  rawTranscriptRows = transcriptRows,
}: {
  transcriptRows: FactTranscriptRow[];
  rawTranscriptRows?: FactTranscriptRow[];
}) {
  const candidates: UserFactCandidate[] = [];
  const seenCandidates = new Set<string>();
  let rolePlayContextUntilRow = -1;
  let pendingFavoriteContext:
    | { factLabel: string; rowIndex: number; sourceText: string }
    | null = null;

  for (let rowIndex = 0; rowIndex < transcriptRows.length; rowIndex += 1) {
    const row = transcriptRows[rowIndex];
    const sourceText = normalizeFactSourceText(row.text);

    if (
      pendingFavoriteContext &&
      rowIndex - pendingFavoriteContext.rowIndex > 6
    ) {
      pendingFavoriteContext = null;
    }

    if (row.speaker !== "user") {
      if (isRolePlayContextText(sourceText)) {
        rolePlayContextUntilRow = rowIndex + 6;
        pendingFavoriteContext = null;
      }

      const agentContext = extractFavoriteContextLabel(sourceText);

      if (agentContext && rowIndex > rolePlayContextUntilRow) {
        pendingFavoriteContext = {
          factLabel: agentContext,
          rowIndex,
          sourceText,
        };
      }

      continue;
    }

    const isRolePlayContext = rowIndex <= rolePlayContextUntilRow;
    const directCandidates = isRolePlayContext
      ? []
      : [
          ...extractDirectFavoriteFactCandidates(sourceText),
          ...extractDirectNameFactCandidates(sourceText),
          ...extractDirectTargetLanguageFactCandidates(sourceText),
        ];
    const contextualCandidate =
      !isRolePlayContext && !directCandidates.length && pendingFavoriteContext
        ? extractContextualFavoriteFact(sourceText, pendingFavoriteContext)
        : null;
    const rowCandidates = contextualCandidate
      ? [contextualCandidate]
      : directCandidates;

    for (const candidate of rowCandidates) {
      if (hasSuspiciousSplitFact(candidate)) {
        continue;
      }

      const rawRow = findMatchingRawRow(row, rawTranscriptRows);
      if (
        rawRow &&
        !isFactCandidateSupportedByRawText(candidate, rawRow.text)
      ) {
        continue;
      }

      const candidateKey = [
        candidate.action ?? "add",
        candidate.factKey,
        normalizeFactTombstoneValue(candidate.factValue),
      ].join(":");

      if (seenCandidates.has(candidateKey)) {
        continue;
      }

      seenCandidates.add(candidateKey);
      candidates.push(candidate);
    }

    if (rowCandidates.length) {
      pendingFavoriteContext = null;
      continue;
    }

    const userContext = extractFavoriteContextLabel(sourceText);

    if (userContext) {
      pendingFavoriteContext = {
        factLabel: userContext,
        rowIndex,
        sourceText,
      };
    }
  }

  return candidates;
}

export function filterUserFactCandidatesByTombstones(
  candidates: UserFactCandidate[],
  tombstoneKeys: Set<string> | Map<string, number>,
  options: { evidenceCreatedAt?: number } = {},
) {
  if (!tombstoneKeys.size) {
    return candidates;
  }

  return candidates.filter((candidate) => {
    if ((candidate.action ?? "add") === "remove") {
      return true;
    }

    return !isBlockedByFactTombstone(candidate, tombstoneKeys, options);
  });
}

export function preferSttTranscriptRowsForFacts<T extends FactTranscriptRow>(
  transcriptRows: T[],
  sttRows: FactSttTranscriptRow[],
) {
  if (!sttRows.length) {
    return transcriptRows;
  }

  const sttTextByClientMessageId = new Map<string, string>();
  const sttTextBySequence = new Map<number, string>();

  for (const row of sttRows) {
    if (row.status !== "ready") {
      continue;
    }

    const text = normalizeFactSourceText(
      row.normalizedSttText ??
        row.normalized_stt_text ??
        row.sttText ??
        row.stt_text ??
        "",
    );

    if (text.length < 2) {
      continue;
    }

    const clientMessageId =
      row.sourceClientMessageId ?? row.source_client_message_id ?? "";

    if (clientMessageId) {
      sttTextByClientMessageId.set(clientMessageId, text);
    }

    sttTextBySequence.set(row.sequence, text);
  }

  if (!sttTextByClientMessageId.size && !sttTextBySequence.size) {
    return transcriptRows;
  }

  return transcriptRows.map((row): T => {
    if (row.speaker !== "user") {
      return row;
    }

    const sttText =
      (row.clientMessageId
        ? sttTextByClientMessageId.get(row.clientMessageId)
        : undefined) ?? sttTextBySequence.get(row.sequence);

    return sttText ? { ...row, text: sttText } : row;
  });
}

export function makeFactTombstoneKey(factKey: string, factValue: string) {
  return `${factKey}:${normalizeFactTombstoneValue(factValue)}`;
}

export function normalizeFactTombstoneValue(value: string) {
  return value
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s\-\u3400-\u9fff]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function shouldReviewUserFactCandidate(candidate: UserFactCandidate) {
  const action = candidate.action ?? "add";

  if (action === "remove") {
    return false;
  }

  const normalizedValue = normalizeFactTombstoneValue(candidate.factValue);

  return (
    QUESTIONABLE_FACT_VALUES.has(normalizedValue) ||
    /\b(?:not|no|maybe|okay|right|sure)\b/i.test(candidate.factValue) ||
    /\b(?:not|no|maybe|okay|right|sure)\s*$/i.test(candidate.sourceText)
  );
}

function isBlockedByFactTombstone(
  candidate: UserFactCandidate,
  tombstoneKeys: Set<string> | Map<string, number>,
  { evidenceCreatedAt }: { evidenceCreatedAt?: number },
) {
  const tombstoneKey = makeFactTombstoneKey(
    candidate.factKey,
    candidate.factValue,
  );

  if (tombstoneKeys instanceof Map) {
    const tombstoneCreatedAt = tombstoneKeys.get(tombstoneKey);

    if (typeof tombstoneCreatedAt !== "number") {
      return false;
    }

    if (typeof evidenceCreatedAt !== "number") {
      return true;
    }

    return tombstoneCreatedAt >= evidenceCreatedAt;
  }

  return tombstoneKeys.has(tombstoneKey);
}

export function normalizeFactSourceText(value: string) {
  return value
    .replace(/\bfa\s+vorite\b/gi, "favorite")
    .replace(/\bfavou\s+rite\b/gi, "favourite")
    .replace(/\brem\s+ember\b/gi, "remember")
    .replace(/\ben\s+glish\b/gi, "English")
    .replace(/\bspa\s+nish\b/gi, "Spanish")
    .replace(/\bfren\s+ch\b/gi, "French")
    .replace(/\bjapa\s+nese\b/gi, "Japanese")
    .replace(/\bko\s+rean\b/gi, "Korean")
    .replace(/\bger\s+man\b/gi, "German")
    .replace(/\bital\s+ian\b/gi, "Italian")
    .replace(/\bportu\s+guese\b/gi, "Portuguese")
    .replace(/学\s*习/gu, "学习")
    .replace(/學\s*習/gu, "学习")
    .replace(/练\s*习/gu, "练习")
    .replace(/練\s*習/gu, "练习")
    .replace(/西\s*班\s*牙\s*语/gu, "西班牙语")
    .replace(/西\s*班\s*牙\s*語/gu, "西班牙语")
    .replace(/英\s*语/gu, "英语")
    .replace(/英\s*語/gu, "英语")
    .replace(/英\s*文/gu, "英文")
    .replace(/法\s*语/gu, "法语")
    .replace(/法\s*語/gu, "法语")
    .replace(/日\s*语/gu, "日语")
    .replace(/日\s*語/gu, "日语")
    .replace(/韩\s*语/gu, "韩语")
    .replace(/韓\s*語/gu, "韩语")
    .replace(/德\s*语/gu, "德语")
    .replace(/德\s*語/gu, "德语")
    .replace(/\bno\s+w\b/gi, "now")
    .replace(/\bdon'\s*t\b/gi, "don't")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

export function isMemoryProbeText(value: string) {
  const text = normalizeFactSourceText(value).toLowerCase();

  return (
    text.includes("?") ||
    /\bwhat\s+(?:is|was|are|were)\s+my\s+(?:favorite|favourite)\b/.test(text) ||
    /\bdo\s+you\s+remember\b/.test(text) ||
    /\bremember\s+me\b/.test(text) ||
    /\bwhat\s+did\s+i\s+tell\s+you\b/.test(text) ||
    /\bwhat\s+do\s+you\s+know\s+about\s+me\b/.test(text)
  );
}

export function isHardFactLikeText(value: string) {
  const text = normalizeFactSourceText(value);
  return SUMMARY_HARD_FACT_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeSessionSummary(value: string | null | undefined) {
  const clean = value?.replace(/\s+/g, " ").trim() ?? "";

  if (!clean) {
    return "";
  }

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .filter((sentence) => !isHardFactLikeText(sentence))
    .filter((sentence) => !isGenericSummaryInstructionSentence(sentence));

  return sentences.join(" ").replace(/\s+/g, " ").trim();
}

export function getInjectableSessionSummary(value: string | null | undefined) {
  const clean = sanitizeSessionSummary(value);

  if (!clean || hasGarbledSessionSummaryText(clean)) {
    return "";
  }

  return clean;
}

function extractDirectFavoriteFactCandidates(text: string) {
  const removal = extractRemovedFavoriteFact(text);

  if (removal) {
    return [removal];
  }

  const changed = extractChangedFavoriteFact(text);

  if (changed) {
    return [changed];
  }

  const explicit = extractExplicitFavoriteFact(text);

  return explicit ? [explicit] : [];
}

function extractDirectNameFactCandidates(text: string) {
  if (isMemoryProbeText(text) || isTemporaryNicknameText(text)) {
    return [];
  }

  for (const pattern of EXPLICIT_NAME_FACT_PATTERNS) {
    const match = text.match(pattern);

    if (!match) {
      continue;
    }

    const factValue = cleanNameFactValue(match[1]);

    if (!factValue || isRejectedNameFactValue(factValue)) {
      continue;
    }

    return [
      {
        factKey: "name",
        factLabel: "name",
        factValue,
        confidence: 0.96,
        sourceText: text,
        action: "replace" as const,
      },
    ];
  }

  return [];
}

function extractDirectTargetLanguageFactCandidates(text: string) {
  if (isTargetLanguageProbeText(text)) {
    return [];
  }

  for (const pattern of EXPLICIT_TARGET_LANGUAGE_FACT_PATTERNS) {
    const match = text.match(pattern);

    if (!match) {
      continue;
    }

    const factValue = cleanTargetLanguageFactValue(match[1]);

    if (!factValue) {
      continue;
    }

    return [
      {
        factKey: "target_language",
        factLabel: "target language",
        factValue,
        confidence: 0.94,
        sourceText: text,
        action: "replace" as const,
      },
    ];
  }

  return [];
}

function extractExplicitFavoriteFact(text: string): UserFactCandidate | null {
  if (isMemoryProbeText(text)) {
    return null;
  }

  const match = text.match(EXPLICIT_FAVORITE_FACT_PATTERN);

  if (!match) {
    return null;
  }

  const factLabel = cleanFactLabel(match[1]);
  const factValue = cleanFactValue(match[2]);
  const labelSlug = slugifyFactLabel(factLabel);

  if (
    !factLabel ||
    !factValue ||
    !labelSlug ||
    isSensitiveFactLabel(factLabel) ||
    isRejectedFactValue(factValue)
  ) {
    return null;
  }

  return {
    factKey: `favorite:${labelSlug}`,
    factLabel: `favorite ${factLabel}`,
    factValue,
    confidence: 0.95,
    sourceText: text,
    action: hasReplacementCue(text) ? "replace" : "add",
  };
}

function extractChangedFavoriteFact(text: string): UserFactCandidate | null {
  if (isMemoryProbeText(text)) {
    return null;
  }

  const match = text.match(CHANGED_FAVORITE_FACT_PATTERN);

  if (!match) {
    return null;
  }

  const factLabel = cleanFactLabel(match[1]);
  const factValue = cleanFactValue(match[2]);
  const labelSlug = slugifyFactLabel(factLabel);

  if (
    !factLabel ||
    !factValue ||
    !labelSlug ||
    isSensitiveFactLabel(factLabel) ||
    isRejectedFactValue(factValue)
  ) {
    return null;
  }

  return {
    factKey: `favorite:${labelSlug}`,
    factLabel: `favorite ${factLabel}`,
    factValue,
    confidence: 0.95,
    sourceText: text,
    action: "replace",
  };
}

function extractRemovedFavoriteFact(text: string): UserFactCandidate | null {
  const labelFirstMatch = text.match(NEGATED_FAVORITE_LABEL_FIRST_PATTERN);
  const valueFirstMatch = text.match(NEGATED_FAVORITE_VALUE_FIRST_PATTERN);
  const match = labelFirstMatch ?? valueFirstMatch;

  if (!match) {
    return null;
  }

  const factLabel = cleanFactLabel(labelFirstMatch ? match[1] : match[2]);
  const factValue = cleanFactValue(labelFirstMatch ? match[2] : match[1]);
  const labelSlug = slugifyFactLabel(factLabel);

  if (
    !factLabel ||
    !factValue ||
    !labelSlug ||
    isSensitiveFactLabel(factLabel) ||
    isRejectedFactValue(factValue)
  ) {
    return null;
  }

  return {
    factKey: `favorite:${labelSlug}`,
    factLabel: `favorite ${factLabel}`,
    factValue,
    confidence: 0.95,
    sourceText: text,
    action: "remove",
  };
}

function extractContextualFavoriteFact(
  text: string,
  context: { factLabel: string; sourceText: string },
): UserFactCandidate | null {
  if (isMemoryProbeText(text) || extractFavoriteContextLabel(text)) {
    return null;
  }

  const factValue = cleanContextualFactValue(text);
  const factLabel = cleanFactLabel(context.factLabel);
  const labelSlug = slugifyFactLabel(factLabel);

  if (
    !factLabel ||
    !factValue ||
    !labelSlug ||
    isSensitiveFactLabel(factLabel) ||
    isRejectedFactValue(factValue)
  ) {
    return null;
  }

  return {
    factKey: `favorite:${labelSlug}`,
    factLabel: `favorite ${factLabel}`,
    factValue,
    confidence: 0.88,
    sourceText: `${context.sourceText} / ${text}`,
    evidenceMode: "contextual_answer",
  };
}

function extractFavoriteContextLabel(text: string) {
  const match = text.match(FAVORITE_CONTEXT_PATTERN);

  if (!match) {
    return "";
  }

  return cleanFactLabel(match[1]);
}

function isGenericSummaryInstructionSentence(value: string) {
  return /^(?:continue naturally|keep the tone|treat any user correction|other user wording to keep in mind:?\s*$)/i.test(
    value.trim(),
  );
}

function isRolePlayContextText(value: string) {
  return ROLE_PLAY_CONTEXT_PATTERN.test(value);
}

function isSensitiveFactLabel(value: string) {
  return SENSITIVE_FACT_LABEL_PATTERN.test(value);
}

function hasGarbledSessionSummaryText(value: string) {
  if (GARBLED_SUMMARY_SCRIPT_PATTERN.test(value)) {
    return true;
  }

  if (/[.!?]{2,}/.test(value)) {
    return true;
  }

  if (/\bwith\s+i\s+go\b/i.test(value)) {
    return true;
  }

  if (GARBLED_SUMMARY_SPLIT_PATTERNS.some((pattern) => pattern.test(value))) {
    return true;
  }

  return isLowInformationSummary(value);
}

function isLowInformationSummary(value: string) {
  const words = value.toLowerCase().match(/[a-z]+/g) ?? [];

  if (words.length < 6) {
    return true;
  }

  const meaningfulWords = words.filter(
    (word) => !LOW_INFORMATION_SUMMARY_WORDS.has(word),
  );
  const uniqueMeaningfulWords = new Set(meaningfulWords);

  return meaningfulWords.length < 4 || uniqueMeaningfulWords.size < 3;
}

function isFactCandidateSupportedByRawText(
  candidate: UserFactCandidate,
  rawText: string,
) {
  if (candidate.factKey === "name") {
    return (
      hasNameSourceSupport(rawText) &&
      hasRawPhraseSupport(candidate.factValue, rawText)
    );
  }

  if (candidate.factKey === "target_language") {
    return (
      hasTargetLanguageSourceSupport(rawText) &&
      hasTargetLanguagePhraseSupport(candidate.factValue, rawText)
    );
  }

  if (candidate.evidenceMode === "contextual_answer") {
    return hasRawPhraseSupport(candidate.factValue, rawText);
  }

  return (
    hasRawPhraseSupport("favorite", rawText) &&
    hasRawPhraseSupport(candidate.factLabel.replace(/^favorite\s+/, ""), rawText) &&
    hasRawPhraseSupport(candidate.factValue, rawText)
  );
}

function hasNameSourceSupport(rawText: string) {
  return (
    /\b(?:name|call|i(?:'|’)m|i\s+am)\b/i.test(rawText) ||
    /(?:我\s*叫|我的名字是|叫我)/.test(rawText)
  );
}

function hasTargetLanguageSourceSupport(rawText: string) {
  return (
    /\b(?:learn|practice|study|speak|learning|practicing|studying)\b/i.test(
      rawText,
    ) ||
    /(?:学|学习|學|學習|练|练习|練|練習)/u.test(rawText)
  );
}

function hasTargetLanguagePhraseSupport(phrase: string, rawText: string) {
  const aliases = TARGET_LANGUAGE_ALIASES_BY_VALUE[phrase] ?? [phrase];

  return aliases.some((alias) => hasRawPhraseSupport(alias, rawText));
}

function hasRawPhraseSupport(phrase: string, rawText: string) {
  const phraseTokens = tokenizeFactText(phrase);
  const rawTokens = tokenizeFactText(rawText);

  if (!phraseTokens.length || !rawTokens.length) {
    return false;
  }

  for (let rawIndex = 0; rawIndex < rawTokens.length; rawIndex += 1) {
    if (matchesPhraseFrom(rawTokens, rawIndex, phraseTokens, 0)) {
      return true;
    }
  }

  return false;
}

function matchesPhraseFrom(
  rawTokens: string[],
  rawIndex: number,
  phraseTokens: string[],
  phraseIndex: number,
): boolean {
  if (phraseIndex >= phraseTokens.length) {
    return true;
  }

  if (rawIndex >= rawTokens.length) {
    return false;
  }

  const target = phraseTokens[phraseIndex];
  let combined = "";

  for (
    let index = rawIndex;
    index < rawTokens.length && index < rawIndex + 4;
    index += 1
  ) {
    combined += rawTokens[index];

    if (combined === target) {
      return matchesPhraseFrom(rawTokens, index + 1, phraseTokens, phraseIndex + 1);
    }

    if (!target.startsWith(combined)) {
      return false;
    }
  }

  return false;
}

function hasSuspiciousSplitFact(candidate: UserFactCandidate) {
  return (
    hasSuspiciousSplitSegment(candidate.factLabel.replace(/^favorite\s+/, "")) ||
    hasSuspiciousSplitSegment(candidate.factValue)
  );
}

function hasSuspiciousSplitSegment(value: string) {
  if (/[\u3400-\u9fff]/u.test(value)) {
    return false;
  }

  const words = tokenizeFactText(value);

  if (words.length < 2) {
    return false;
  }

  return words.some((word, index) => {
    if (word.length <= 2) {
      return true;
    }

    if (index > 0 && word.length <= 4 && !COMMON_SHORT_FACT_WORDS.has(word)) {
      return true;
    }

    return false;
  });
}

function findMatchingRawRow(
  row: FactTranscriptRow,
  rawTranscriptRows: FactTranscriptRow[],
) {
  return rawTranscriptRows.find(
    (rawRow) =>
      rawRow.sequence === row.sequence &&
      rawRow.speaker === row.speaker,
  );
}

function cleanFactLabel(value: string) {
  return cleanFactSegment(value, 6)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanFactValue(value: string) {
  return cleanFactSegment(value, 8)
    .replace(/^(?:now|currently)\s+/i, "")
    .replace(/\b(?:now|currently|these days|instead|anymore|any more)\b.*$/i, "")
    .replace(/[^a-z0-9\s'’-]/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function cleanNameFactValue(value: string) {
  const segment = cleanFactSegment(value, 3);
  const chineseName = segment.match(/[\u3400-\u9fff]{1,6}/u)?.[0] ?? "";

  if (chineseName) {
    return chineseName;
  }

  const words = segment.match(/[a-z][a-z'’-]{1,40}/gi) ?? [];

  if (!words.length || words.length > 3) {
    return "";
  }

  const normalizedWords = maybeJoinSplitLatinName(words);

  return normalizedWords
    .map((word) => {
      const lower = word.toLowerCase();
      return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
    })
    .join(" ");
}

function maybeJoinSplitLatinName(words: string[]) {
  if (words.length !== 2) {
    return words;
  }

  const [first, second] = words;
  const couldBeSplitSingleName =
    first.length + second.length >= 4 &&
    first.length + second.length <= 12 &&
    (first.length <= 2 || second.length <= 2);

  return couldBeSplitSingleName ? [`${first}${second}`] : words;
}

const TARGET_LANGUAGE_VALUES = new Set([
  "English",
  "Spanish",
  "French",
  "Japanese",
  "Korean",
  "German",
  "Italian",
  "Portuguese",
  "Chinese",
  "Mandarin",
  "Cantonese",
]);

const TARGET_LANGUAGE_ALIASES_BY_VALUE: Record<string, string[]> = {
  Cantonese: ["Cantonese", "粤语"],
  Chinese: ["Chinese", "中文", "汉语"],
  English: ["English", "英语", "英文"],
  French: ["French", "法语"],
  German: ["German", "德语"],
  Italian: ["Italian", "意大利语"],
  Japanese: ["Japanese", "日语"],
  Korean: ["Korean", "韩语"],
  Mandarin: ["Mandarin", "普通话"],
  Portuguese: ["Portuguese", "葡萄牙语"],
  Spanish: ["Spanish", "西班牙语", "西语"],
};

function cleanTargetLanguageFactValue(value: string) {
  const segment = normalizeFactSourceText(value)
    .replace(/^(?:to\s+)?(?:learn|practice|study|speak)\s+/i, "")
    .replace(/[，。！？,.!?].*$/u, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!segment) {
    return "";
  }

  for (const [factValue, aliases] of Object.entries(
    TARGET_LANGUAGE_ALIASES_BY_VALUE,
  )) {
    if (
      aliases.some((alias) => {
        if (/[\u3400-\u9fff]/u.test(alias)) {
          return segment.includes(alias);
        }

        return new RegExp(`\\b${alias}\\b`, "i").test(segment);
      })
    ) {
      return factValue;
    }
  }

  const words = segment.match(/[a-z][a-z\s]{1,40}/i)?.[0] ?? "";
  const normalized = words
    .replace(/\b(?:language|conversation|speaking|please|today|now)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const titleCase = normalized
    ? normalized
        .split(" ")
        .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
        .join(" ")
    : "";

  return TARGET_LANGUAGE_VALUES.has(titleCase) ? titleCase : "";
}

function isTemporaryNicknameText(value: string) {
  const normalized = normalizeFactTombstoneValue(value);

  return (
    TEMPORARY_NICKNAME_SOURCE_PATTERN.test(value) ||
    /\b(?:call\s+me|叫我)\b.*\b(?:xiao\s*guang|xiaoguang|xing\s*he|xinghe)\b/i.test(
      normalized,
    )
  );
}

function isTargetLanguageProbeText(value: string) {
  const text = normalizeFactSourceText(value).toLowerCase();

  return (
    /\bwhat\s+language\b/.test(text) ||
    /\bwhich\s+language\b/.test(text) ||
    /(?:什么|哪种|哪个).*(?:语言|外语)/u.test(text)
  );
}

function isRejectedNameFactValue(value: string) {
  const normalized = normalizeFactTombstoneValue(value);

  return (
    !normalized ||
    normalized.split(" ").length > 3 ||
    REJECTED_NAME_FACT_VALUES.has(normalized) ||
    /\b(?:xiao\s*guang|xiaoguang|xing\s*he|xinghe)\b/i.test(normalized) ||
    /^(?:小光|星河)$/.test(value.trim())
  );
}

function slugifyFactLabel(value: string) {
  return value
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function isRejectedFactValue(value: string) {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return (
    !normalized ||
    normalized.split(" ").length > 8 ||
    /\b(?:favorite|favourite|remember|what|which|who|where|when)\b/.test(
      normalized,
    )
  );
}

function cleanFactSegment(value: string, maxWords: number) {
  const withoutTrailingClause = value
    .split(/\b(?:but|because|though|although|so)\b/i)[0]
    .replace(/\s+/g, " ")
    .replace(/^[\s,.:;!?]+|[\s,.:;!?]+$/g, "")
    .trim();

  if (!withoutTrailingClause) {
    return "";
  }

  return withoutTrailingClause.split(/\s+/).slice(0, maxWords).join(" ");
}

function cleanContextualFactValue(value: string) {
  const text = value
    .replace(/^(?:it\s+is|it's|they\s+are|they're|that\s+is|that's|is|are|would\s+be)\s+/i, "")
    .replace(/^i\s+(?:really\s+)?(?:like|love|enjoy)\s+/i, "")
    .trim();
  const words = text.match(/[a-z0-9'’-]+/gi) ?? [];

  if (!words.length || words.length > 5) {
    return "";
  }

  return cleanFactValue(words.join(" "));
}

function hasReplacementCue(text: string) {
  return /\b(?:now|currently|these days|instead)\b/i.test(text);
}

function tokenizeFactText(value: string) {
  return (
    normalizeFactSourceText(value)
      .toLowerCase()
      .replace(/[’']/g, "")
      .match(/[a-z0-9]+|[\u3400-\u9fff]/g) ?? []
  );
}
