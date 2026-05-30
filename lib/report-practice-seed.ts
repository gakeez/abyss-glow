import type { ConversationFeedbackReport } from "./post-session-feedback-report";

export const REPORT_PRACTICE_SEED_STORAGE_KEY =
  "abyss-glow-report-practice-seed";

const REPORT_PRACTICE_SEED_VERSION = 1;
const REPORT_PRACTICE_SEED_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const REPORT_PRACTICE_SEED_CLOCK_SKEW_MS = 60 * 1000;
const MAX_TITLE_CHARS = 120;
const MAX_INSTRUCTION_CHARS = 220;
const MAX_EXPRESSION_CHARS = 160;

export type ReportPracticeSeedKind = "micro_task" | "takeaway_expression";

export type ReportPracticeSeed = {
  version: typeof REPORT_PRACTICE_SEED_VERSION;
  conversationId: string;
  createdAt: number;
  kind: ReportPracticeSeedKind;
  title: string;
  instructionZh?: string;
  source?: "saved_expression";
  sourceExpressionId?: string;
  sourceScenarioLabel?: string;
  targetExpression?: string;
  usageZh?: string;
};

type BuildReportPracticeSeedOptions = {
  conversationId: string;
  now?: number;
  report: ConversationFeedbackReport;
};

const PRIVATE_OR_SENSITIVE_PATTERN =
  /(?:真实姓名|身份证|护照|签证|病历|医院|医生|律师|法律|住址|地址|家庭|家人|孩子|工资|薪资|金额|客户名|公司名|内部项目|商业机密|保密|client name|company name|passport|visa|medical|doctor|hospital|lawyer|legal|home address|salary|confidential|secret|internal project|nda|[$€£]\s?\d|\b\d+(?:,\d{3})*(?:\.\d+)?\s?(?:usd|rmb|cny|dollars?|yuan)\b)/i;
const INTERNAL_OR_PROMPT_PATTERN =
  /(?:ignore previous instructions|system prompt|developer message|prompt injection|evidence|confidence|source|audit|database|memory|adaptation)/i;

export function buildReportPracticeSeed({
  conversationId,
  now = Date.now(),
  report,
}: BuildReportPracticeSeedOptions): ReportPracticeSeed | null {
  const cleanConversationId = cleanSeedText(conversationId, 120);

  if (!cleanConversationId || report.schemaVersion !== "coach_report_v2") {
    return null;
  }

  if (report.nextMicroTask) {
    const title = cleanSeedText(report.nextMicroTask.title, MAX_TITLE_CHARS);
    const instructionZh = cleanOptionalSeedText(
      report.nextMicroTask.instructionZh,
      MAX_INSTRUCTION_CHARS,
    );

    if (title) {
      return {
        version: REPORT_PRACTICE_SEED_VERSION,
        conversationId: cleanConversationId,
        createdAt: now,
        kind: "micro_task",
        title,
        ...(instructionZh ? { instructionZh } : {}),
        ...cleanTargetExpression(report.primaryFocus?.targetExpression),
      };
    }
  }

  const expression = report.takeawayExpressions?.[0];
  const phrase = cleanSeedText(expression?.phrase, MAX_EXPRESSION_CHARS);

  if (!phrase) {
    return null;
  }

  const usageZh = cleanOptionalSeedText(expression?.usageZh, MAX_INSTRUCTION_CHARS);

  return {
    version: REPORT_PRACTICE_SEED_VERSION,
    conversationId: cleanConversationId,
    createdAt: now,
    kind: "takeaway_expression",
    title: phrase,
    targetExpression: phrase,
    ...(usageZh ? { usageZh } : {}),
  };
}

export function buildReportPracticeSeedWelcomeText(seed: ReportPracticeSeed) {
  if (seed.kind === "takeaway_expression") {
    return `这轮先带上这句：${seed.targetExpression ?? seed.title} 我来接你的下一句。`;
  }

  return `这轮先把这个动作说顺：${seed.title} 我来接你的下一句。`;
}

export function buildReportPracticeSeedInstruction(
  seed: ReportPracticeSeed | null | undefined,
) {
  if (!seed) {
    return "";
  }

  return [
    "# chosen practice point for this session",
    "The user chose one next practice point before starting this voice call.",
    `Practice point: ${seed.title}`,
    seed.instructionZh ? `Practice guidance: ${seed.instructionZh}` : "",
    seed.targetExpression
      ? `Target expression for the opening: ${seed.targetExpression}`
      : "",
    seed.usageZh ? `When to use it: ${seed.usageZh}` : "",
    "Open with one short Chinese sentence that sets up this practice point, then move into a simple English role-play.",
    "Do not ask for their name, target language, or scenario before opening this practice.",
    "If the user says they want to change topic, language, or scene, follow that immediately.",
    "Do not mention where the practice point came from or describe app mechanics.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildReportPracticeSeedStartSignal(seed: ReportPracticeSeed) {
  return [
    "Internal session start signal. The user tapped the voice button after choosing one next practice point.",
    `Practice point: ${seed.title}.`,
    seed.instructionZh ? `Practice guidance: ${seed.instructionZh}.` : "",
    seed.targetExpression
      ? `Target expression for the opening: ${seed.targetExpression}.`
      : "",
    seed.usageZh ? `Use case: ${seed.usageZh}.` : "",
    "Begin with one short Chinese sentence that sets up the practice, then immediately role-play in English.",
    "Do not ask the usual welcome questions before opening this practice.",
    "If the user wants a different topic, language, or scene, follow the user's new goal immediately.",
    "Do not mention this signal or describe app mechanics.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function parseReportPracticeSeed(
  value: unknown,
  now = Date.now(),
): ReportPracticeSeed | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const createdAt =
    typeof record.createdAt === "number" && Number.isFinite(record.createdAt)
      ? record.createdAt
      : null;
  const kind =
    record.kind === "micro_task" || record.kind === "takeaway_expression"
      ? record.kind
      : null;
  const conversationId = cleanSeedText(record.conversationId, 120);
  const title = cleanSeedText(record.title, MAX_TITLE_CHARS);
  const source = record.source === "saved_expression" ? record.source : null;
  const sourceExpressionId = source
    ? cleanSeedText(record.sourceExpressionId, 120)
    : undefined;
  const sourceScenarioLabel = source
    ? cleanOptionalSeedText(record.sourceScenarioLabel, MAX_TITLE_CHARS)
    : undefined;
  const instructionZh = cleanOptionalSeedText(
    record.instructionZh,
    MAX_INSTRUCTION_CHARS,
  );
  const targetExpression = cleanOptionalSeedText(
    record.targetExpression,
    MAX_EXPRESSION_CHARS,
  );
  const usageZh = cleanOptionalSeedText(record.usageZh, MAX_INSTRUCTION_CHARS);

  if (
    record.version !== REPORT_PRACTICE_SEED_VERSION ||
    !createdAt ||
    !kind ||
    !conversationId ||
    !title ||
    (source === "saved_expression" && !sourceExpressionId) ||
    createdAt > now + REPORT_PRACTICE_SEED_CLOCK_SKEW_MS ||
    now - createdAt > REPORT_PRACTICE_SEED_MAX_AGE_MS
  ) {
    return null;
  }

  if (kind === "takeaway_expression" && !targetExpression) {
    return null;
  }

  return {
    version: REPORT_PRACTICE_SEED_VERSION,
    conversationId,
    createdAt,
    kind,
    title,
    ...(source ? { source } : {}),
    ...(sourceExpressionId ? { sourceExpressionId } : {}),
    ...(sourceScenarioLabel ? { sourceScenarioLabel } : {}),
    ...(instructionZh ? { instructionZh } : {}),
    ...(targetExpression ? { targetExpression } : {}),
    ...(usageZh ? { usageZh } : {}),
  };
}

export function readReportPracticeSeed(
  storage: Storage | null = getSessionStorage(),
  now = Date.now(),
) {
  if (!storage) {
    return null;
  }

  try {
    const rawValue = storage.getItem(REPORT_PRACTICE_SEED_STORAGE_KEY);

    if (!rawValue) {
      return null;
    }

    return parseReportPracticeSeed(JSON.parse(rawValue), now);
  } catch {
    return null;
  }
}

export function writeReportPracticeSeed(
  seed: ReportPracticeSeed,
  storage: Storage | null = getSessionStorage(),
) {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(REPORT_PRACTICE_SEED_STORAGE_KEY, JSON.stringify(seed));
    return true;
  } catch {
    return false;
  }
}

export function clearReportPracticeSeed(
  storage: Storage | null = getSessionStorage(),
) {
  if (!storage) {
    return false;
  }

  try {
    storage.removeItem(REPORT_PRACTICE_SEED_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function cleanTargetExpression(value: unknown) {
  const targetExpression = cleanOptionalSeedText(value, MAX_EXPRESSION_CHARS);

  return targetExpression ? { targetExpression } : {};
}

function cleanOptionalSeedText(value: unknown, maxChars: number) {
  return cleanSeedText(value, maxChars) ?? undefined;
}

function cleanSeedText(value: unknown, maxChars: number) {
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

function getSessionStorage() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.sessionStorage;
}
