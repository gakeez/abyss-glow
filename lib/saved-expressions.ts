import type { ReportPracticeSeed } from "./report-practice-seed";

export const SAVED_EXPRESSIONS_LIMIT = 20;

const MAX_PHRASE_CHARS = 160;
const MAX_USAGE_CHARS = 220;
const PRIVATE_OR_SENSITIVE_PATTERN =
  /(?:真实姓名|身份证|护照|签证|病历|医院|医生|律师|法律|住址|地址|家庭|家人|孩子|工资|薪资|金额|客户名|公司名|内部项目|商业机密|保密|client name|company name|passport|visa|medical|doctor|hospital|lawyer|legal|home address|salary|confidential|secret|internal project|nda|[$€£]\s?\d|\b\d+(?:,\d{3})*(?:\.\d+)?\s?(?:usd|rmb|cny|dollars?|yuan)\b)/i;
const INTERNAL_OR_PROMPT_PATTERN =
  /(?:ignore previous instructions|system prompt|developer message|prompt injection|evidence|confidence|source|audit|database|memory|adaptation)/i;

export type SavedExpressionListItem = {
  id: string;
  phrase: string;
  usageZh: string;
  sourceConversationId: string;
  sourceExpressionIndex: number;
  sourcePracticeMode: string | null;
  sourceScenarioId: string | null;
  sourceScenarioLabel: string;
  createdAt: number;
  updatedAt: number;
};

export type SavableExpressionCandidate = {
  phrase: string;
  phraseNorm: string;
  usageZh: string;
};

export function buildSavableExpressionCandidate(value: {
  phrase?: unknown;
  usageZh?: unknown;
}): SavableExpressionCandidate | null {
  const phrase = cleanSavedExpressionText(value.phrase, MAX_PHRASE_CHARS);
  const usageZh = cleanSavedExpressionText(value.usageZh, MAX_USAGE_CHARS);

  if (!phrase || !usageZh) {
    return null;
  }

  const phraseNorm = normalizeSavedExpressionPhrase(phrase);

  if (!phraseNorm) {
    return null;
  }

  return { phrase, phraseNorm, usageZh };
}

export function normalizeSavedExpressionPhrase(value: string) {
  return value
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bcan not\b/g, "cannot")
    .replace(/\bdo not\b/g, "don't")
    .replace(/\bi am\b/g, "i'm")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildReportPracticeSeedFromSavedExpression(
  expression: SavedExpressionListItem,
  now = Date.now(),
): ReportPracticeSeed {
  return {
    version: 1,
    conversationId: expression.id,
    createdAt: now,
    kind: "takeaway_expression",
    source: "saved_expression",
    sourceExpressionId: expression.id,
    sourceScenarioLabel: expression.sourceScenarioLabel,
    title: expression.phrase,
    targetExpression: expression.phrase,
    usageZh: expression.usageZh,
  };
}

export function formatSavedExpressionDate(timestamp: number) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return "最近";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    day: "numeric",
    month: "numeric",
  }).format(new Date(timestamp));
}

function cleanSavedExpressionText(value: unknown, maxChars: number) {
  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value.replace(/\s+/g, " ").trim();

  if (
    !cleaned ||
    cleaned.length > maxChars ||
    PRIVATE_OR_SENSITIVE_PATTERN.test(cleaned) ||
    INTERNAL_OR_PROMPT_PATTERN.test(cleaned)
  ) {
    return null;
  }

  return cleaned;
}
