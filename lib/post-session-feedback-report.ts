import { GoogleGenAI } from "@google/genai";
import {
  SCENARIO_PLAN_STEPS,
  SCENARIO_PRESETS,
  type ScenarioPracticeContext,
} from "./practice-plan";
import type { UserTurnVadMetadata } from "@/lib/user-turn-vad";

export type FeedbackSuggestionCategory =
  | "grammar"
  | "wording"
  | "vocabulary"
  | "fluency";

export type FeedbackReportSuggestion = {
  category: FeedbackSuggestionCategory;
  userText: string;
  betterText: string;
  explanationZh: string;
};

export type FeedbackReportLineEdit = {
  userText: string;
  betterText: string;
  explanationZh: string;
};

export type FeedbackStarRating = 1 | 2 | 3 | 4 | 5;

export type CoachReportV2SessionWin = {
  title: string;
  detailZh: string;
};

export type CoachReportV2PrimaryFocus = {
  title: string;
  reasonZh?: string;
  targetExpression?: string;
};

export type CoachReportV2KeyEpisodeKind = "keep" | "improve" | "pattern";

export type CoachReportV2KeyEpisode = {
  kind: CoachReportV2KeyEpisodeKind;
  userText?: string;
  userTextVerified?: true;
  betterText?: string;
  pattern?: string;
  explanationZh: string;
};

export type CoachReportV2TakeawayExpression = {
  phrase: string;
  usageZh: string;
};

export type CoachReportV2NextMicroTask = {
  title: string;
  instructionZh: string;
  successCriteria: string[];
};

export type CoachReportV2Safety = {
  matchedUserTextCount: number;
  droppedUserTextCount: number;
};

export type FeedbackDimensionKey =
  | "fluency"
  | "accuracy"
  | "scenarioFit"
  | "interaction";

export type FeedbackDimensionRating = {
  stars: FeedbackStarRating;
  summary: string;
};

export type FeedbackDimensionRatings = Partial<
  Record<FeedbackDimensionKey, FeedbackDimensionRating>
>;

export type FeedbackReportQualityOverall =
  | "usable"
  | "no_clear_suggestions"
  | "low_confidence";

export type FeedbackReportQuality = {
  overall: FeedbackReportQualityOverall;
  usableTurnCount: number;
  lowConfidenceTurnCount: number;
  skippedTurnCount: number;
};

export type FeedbackTurnAssessmentStatus =
  | "usable"
  | "low_confidence"
  | "skipped";

export type FeedbackTurnSemanticSource =
  | "stt_primary"
  | "stt_with_live_fluency_signal"
  | "unclear";

export type FeedbackTurnEligibility =
  | "eligible"
  | "soft_suggestion_only"
  | "ineligible";

export type FeedbackTurnAssessment = {
  sequence: number;
  status: FeedbackTurnAssessmentStatus;
  semanticSource: FeedbackTurnSemanticSource;
  feedbackEligibility: FeedbackTurnEligibility;
  reason: string;
};

export type ConversationFeedbackReport = {
  schemaVersion?: "feedback_alignment_v1" | "coach_report_v2";
  quality?: FeedbackReportQuality;
  turnAssessments?: FeedbackTurnAssessment[];
  overallStars?: FeedbackStarRating;
  dimensionRatings?: FeedbackDimensionRatings;
  coachSummary?: string;
  strengths?: string[];
  improvementAreas?: string[];
  suggestions: FeedbackReportSuggestion[];
  lineEdits?: FeedbackReportLineEdit[];
  whatWorked?: string;
  whatWasRough?: string;
  suggestedImprovement?: string;
  nextDrill?: string;
  nextPractice?: string;
  listeningFollowup?: string;
  sessionWin?: CoachReportV2SessionWin;
  primaryFocus?: CoachReportV2PrimaryFocus;
  keyEpisodes?: CoachReportV2KeyEpisode[];
  takeawayExpressions?: CoachReportV2TakeawayExpression[];
  nextMicroTask?: CoachReportV2NextMicroTask;
  safety?: CoachReportV2Safety;
};

export type ConversationPracticeTarget = {
  source: "saved_expression";
  targetExpression: string;
  usageZh: string;
  sourceScenarioLabel?: string;
};

export type FeedbackReportSourceTurn = {
  sequence: number;
  agentPromptText?: string;
  sttText: string;
  liveText?: string;
  vadMetadata?: UserTurnVadMetadata;
};

type ParsedSuggestionRecord = {
  category?: unknown;
  user_text?: unknown;
  userText?: unknown;
  better_text?: unknown;
  betterText?: unknown;
  explanation_zh?: unknown;
  explanationZh?: unknown;
};

type ParsedLineEditRecord = {
  user_text?: unknown;
  userText?: unknown;
  better_text?: unknown;
  betterText?: unknown;
  explanation_zh?: unknown;
  explanationZh?: unknown;
};

type ParsedDimensionRatingRecord = {
  stars?: unknown;
  summary?: unknown;
};

type ParsedTurnAssessmentRecord = {
  sequence?: unknown;
  status?: unknown;
  semanticSource?: unknown;
  semantic_source?: unknown;
  feedbackEligibility?: unknown;
  feedback_eligibility?: unknown;
  reason?: unknown;
};

type ParsedCoachReportV2ObjectRecord = Record<string, unknown>;

type ParseFeedbackReportOptions = {
  maxTurnAssessments?: number;
  expectedSequences?: number[];
  practiceContext?: ScenarioPracticeContext | null;
  practiceTarget?: ConversationPracticeTarget | null;
  sourceTurns?: FeedbackReportSourceTurn[];
};

export const FEEDBACK_ALIGNMENT_SCHEMA_VERSION = "feedback_alignment_v1";
export const COACH_REPORT_V2_SCHEMA_VERSION = "coach_report_v2";
const DEFAULT_FEEDBACK_REPORT_MODEL = "gemini-2.5-flash";
const MAX_REPORT_TURNS = 18;
const MAX_REPORT_INPUT_CHARS = 14000;
const MAX_REPORT_OUTPUT_TOKENS = 2000;
const VALID_CATEGORIES = new Set<FeedbackSuggestionCategory>([
  "grammar",
  "wording",
  "vocabulary",
  "fluency",
]);
const VALID_QUALITY_OVERALLS = new Set<FeedbackReportQualityOverall>([
  "usable",
  "no_clear_suggestions",
  "low_confidence",
]);
const VALID_TURN_STATUSES = new Set<FeedbackTurnAssessmentStatus>([
  "usable",
  "low_confidence",
  "skipped",
]);
const VALID_SEMANTIC_SOURCES = new Set<FeedbackTurnSemanticSource>([
  "stt_primary",
  "stt_with_live_fluency_signal",
  "unclear",
]);
const VALID_FEEDBACK_ELIGIBILITIES = new Set<FeedbackTurnEligibility>([
  "eligible",
  "soft_suggestion_only",
  "ineligible",
]);
const FEEDBACK_DIMENSION_KEYS = [
  "fluency",
  "accuracy",
  "scenarioFit",
  "interaction",
] as const satisfies readonly FeedbackDimensionKey[];
const VALID_KEY_EPISODE_KINDS = new Set<CoachReportV2KeyEpisodeKind>([
  "keep",
  "improve",
  "pattern",
]);

export function getFeedbackReportModel() {
  return (
    process.env.GEMINI_FEEDBACK_REPORT_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_FEEDBACK_REPORT_MODEL
  );
}

export function isFeedbackReportEnabled() {
  return process.env.POST_SESSION_FEEDBACK_REPORT_ENABLED === "true";
}

export function isCoachReportV2(
  report: ConversationFeedbackReport | null | undefined,
): report is ConversationFeedbackReport & {
  schemaVersion: typeof COACH_REPORT_V2_SCHEMA_VERSION;
} {
  return report?.schemaVersion === COACH_REPORT_V2_SCHEMA_VERSION;
}

export async function generateConversationFeedbackReport({
  model = getFeedbackReportModel(),
  practiceContext,
  practiceTarget,
  turns,
}: {
  model?: string;
  practiceContext?: ScenarioPracticeContext | null;
  practiceTarget?: ConversationPracticeTarget | null;
  turns: FeedbackReportSourceTurn[];
}): Promise<ConversationFeedbackReport> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const usableTurns = turns
    .filter((turn) => turn.sttText.trim())
    .sort((left, right) => left.sequence - right.sequence)
    .slice(0, MAX_REPORT_TURNS);

  if (!usableTurns.length) {
    return { suggestions: [] };
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: buildFeedbackReportPrompt(
      usableTurns,
      practiceContext,
      practiceTarget,
    ),
    config: {
      maxOutputTokens: MAX_REPORT_OUTPUT_TOKENS,
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  return parseFeedbackReportResponse(response.text, {
    expectedSequences: usableTurns.map((turn) => turn.sequence),
    maxTurnAssessments: usableTurns.length,
    practiceContext,
    practiceTarget,
    sourceTurns: usableTurns,
  });
}

export function parseFeedbackReportResponse(
  value: string | undefined,
  options: ParseFeedbackReportOptions = {},
): ConversationFeedbackReport {
  const expectedSequences = getExpectedSequences(options);

  if (!value?.trim()) {
    return buildFallbackFeedbackReportForResponse(options, expectedSequences);
  }

  try {
    const parsed = parseFeedbackReportJson(value);
    if (isParsedCoachReportV2(parsed)) {
      return parseCoachReportV2Response(parsed, options);
    }

    return parseLegacyFeedbackReportResponse(parsed, options, expectedSequences);
  } catch {
    return buildFallbackFeedbackReportForResponse(options, expectedSequences);
  }
}

export function hasConversationFeedbackReportContent(
  report: ConversationFeedbackReport,
) {
  return Boolean(
    report.suggestions.length ||
      report.lineEdits?.length ||
      report.overallStars ||
      report.coachSummary ||
      report.strengths?.length ||
      report.improvementAreas?.length ||
      report.whatWorked ||
      report.whatWasRough ||
      report.suggestedImprovement ||
      report.nextDrill ||
      report.nextPractice ||
      report.listeningFollowup ||
      report.sessionWin ||
      report.primaryFocus ||
      report.keyEpisodes?.length ||
      report.takeawayExpressions?.length ||
      report.nextMicroTask,
  );
}

function parseLegacyFeedbackReportResponse(
  parsed: unknown,
  options: ParseFeedbackReportOptions,
  expectedSequences: number[],
): ConversationFeedbackReport {
  const rawSuggestions = getRawSuggestions(parsed);
  const suggestions = rawSuggestions
    .map(parseSuggestion)
    .filter((item): item is FeedbackReportSuggestion => Boolean(item))
    .slice(0, 3);
  const lineEdits = getRawLineEdits(parsed)
    .map(parseLineEdit)
    .filter((item): item is FeedbackReportLineEdit => Boolean(item))
    .slice(0, 3);
  const overallStars = parseStarRating(
    getRecordValue(parsed, "overallStars", "overall_stars"),
  );
  const dimensionRatings = parseDimensionRatings(
    getRecordValue(parsed, "dimensionRatings", "dimension_ratings"),
  );
  const coachSummary = parseCoachingFeedbackText(
    getRecordValue(parsed, "coachSummary", "coach_summary"),
    360,
  );
  const strengths = parseCoachingTextArray(
    getRecordValue(parsed, "strengths", "strengths"),
    3,
    220,
  );
  const improvementAreas = parseCoachingTextArray(
    getRecordValue(parsed, "improvementAreas", "improvement_areas"),
    3,
    260,
  );
  const whatWorked = parseCoachingFeedbackText(
    getRecordValue(parsed, "whatWorked", "what_worked"),
    260,
  );
  const whatWasRough = parseCoachingFeedbackText(
    getRecordValue(parsed, "whatWasRough", "what_was_rough"),
    260,
  );
  const suggestedImprovement = parseCoachingFeedbackText(
    getRecordValue(parsed, "suggestedImprovement", "suggested_improvement"),
    320,
  );
  const nextDrill = parseCoachingFeedbackText(
    getRecordValue(parsed, "nextDrill", "next_drill"),
    360,
  );
  const nextPractice = parseCoachingFeedbackText(
    getRecordValue(parsed, "nextPractice", "next_practice"),
    360,
  );
  const listeningFollowup = parseListeningFollowup(
    getRecordValue(parsed, "listeningFollowup", "listening_followup"),
  );
  const parsedQuality = parseQuality(parsed);
  const parsedTurnAssessments = getRawTurnAssessments(parsed)
    .map(parseTurnAssessment)
    .filter((item): item is FeedbackTurnAssessment => Boolean(item))
    .slice(0, options.maxTurnAssessments ?? MAX_REPORT_TURNS);
  const turnAssessments = normalizeTurnAssessments({
    expectedSequences,
    parsedTurnAssessments,
  });
  const quality = expectedSequences.length
    ? buildQualityFromAssessments(turnAssessments, suggestions.length)
    : parsedQuality;
  const schemaVersion =
    quality || turnAssessments.length
      ? FEEDBACK_ALIGNMENT_SCHEMA_VERSION
      : undefined;

  const report: ConversationFeedbackReport = {
    ...(schemaVersion ? { schemaVersion } : {}),
    ...(quality ? { quality } : {}),
    ...(turnAssessments.length ? { turnAssessments } : {}),
    ...(overallStars ? { overallStars } : {}),
    ...(dimensionRatings ? { dimensionRatings } : {}),
    ...(coachSummary ? { coachSummary } : {}),
    ...(strengths.length ? { strengths } : {}),
    ...(improvementAreas.length ? { improvementAreas } : {}),
    ...(lineEdits.length ? { lineEdits } : {}),
    ...(whatWorked ? { whatWorked } : {}),
    ...(whatWasRough ? { whatWasRough } : {}),
    ...(suggestedImprovement ? { suggestedImprovement } : {}),
    ...(nextDrill ? { nextDrill } : {}),
    ...(nextPractice ? { nextPractice } : {}),
    ...(listeningFollowup ? { listeningFollowup } : {}),
    suggestions,
  };

  return addScenarioDetailedReviewFallback(report, options);
}

function parseCoachReportV2Response(
  parsed: unknown,
  options: ParseFeedbackReportOptions,
): ConversationFeedbackReport {
  const parsedTurnAssessments = getRawTurnAssessments(parsed)
    .map(parseTurnAssessment)
    .filter((item): item is FeedbackTurnAssessment => Boolean(item))
    .slice(0, options.maxTurnAssessments ?? MAX_REPORT_TURNS);
  const expectedSequences = getExpectedSequences(options);
  const turnAssessments = normalizeTurnAssessments({
    expectedSequences,
    parsedTurnAssessments,
  });
  const { keyEpisodes, safety } = parseCoachReportV2KeyEpisodes(
    getRecordValue(parsed, "keyEpisodes", "key_episodes"),
    options.sourceTurns ?? [],
  );
  const sessionWin = parseCoachReportV2SessionWin(
    getRecordValue(parsed, "sessionWin", "session_win"),
  );
  const primaryFocus = parseCoachReportV2PrimaryFocus(
    getRecordValue(parsed, "primaryFocus", "primary_focus"),
  );
  const takeawayExpressions = parseCoachReportV2TakeawayExpressions(
    getRecordValue(parsed, "takeawayExpressions", "takeaway_expressions"),
  );
  const nextMicroTask = parseCoachReportV2NextMicroTask(
    getRecordValue(parsed, "nextMicroTask", "next_micro_task"),
  );
  const resolvedNextMicroTask =
    nextMicroTask ??
    buildCoachReportV2FallbackMicroTask({
      primaryFocus,
      sessionWin,
      takeawayExpressions,
    });
  const report: ConversationFeedbackReport = {
    schemaVersion: COACH_REPORT_V2_SCHEMA_VERSION,
    ...(turnAssessments.length ? { turnAssessments } : {}),
    ...(turnAssessments.length
      ? { quality: buildQualityFromAssessments(turnAssessments, 0) }
      : {}),
    ...(sessionWin ? { sessionWin } : {}),
    ...(primaryFocus ? { primaryFocus } : {}),
    ...(keyEpisodes.length ? { keyEpisodes } : {}),
    ...(takeawayExpressions.length ? { takeawayExpressions } : {}),
    ...(resolvedNextMicroTask ? { nextMicroTask: resolvedNextMicroTask } : {}),
    ...(safety.matchedUserTextCount || safety.droppedUserTextCount
      ? { safety }
      : {}),
    suggestions: [],
  };

  return applyPracticeTargetToCoachReportV2(report, options.practiceTarget);
}

export type FeedbackReportTrendInput = {
  conversationId: string;
  report: ConversationFeedbackReport | null;
  updatedAt: number;
};

export type FeedbackReportTrend = {
  reportCount: number;
  latestStars: FeedbackStarRating | null;
  averageStars: number | null;
  direction: "up" | "down" | "steady" | "unknown";
  summary: string;
  recentReports: Array<{
    conversationId: string;
    overallStars: FeedbackStarRating;
    updatedAt: number;
  }>;
};

export function buildFeedbackReportTrend(
  reports: FeedbackReportTrendInput[],
): FeedbackReportTrend {
  const recentReports = reports
    .map((item) => ({
      conversationId: item.conversationId,
      overallStars: item.report?.overallStars,
      updatedAt: item.updatedAt,
    }))
    .filter(
      (
        item,
      ): item is {
        conversationId: string;
        overallStars: FeedbackStarRating;
        updatedAt: number;
      } => Boolean(item.overallStars),
    )
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, 6);

  if (!recentReports.length) {
    return {
      reportCount: 0,
      latestStars: null,
      averageStars: null,
      direction: "unknown",
      summary: "还没有足够的学习报告来判断趋势。",
      recentReports: [],
    };
  }

  const latestStars = recentReports[0].overallStars;
  const averageStars =
    Math.round(
      (recentReports.reduce((sum, item) => sum + item.overallStars, 0) /
        recentReports.length) *
        10,
    ) / 10;

  if (recentReports.length === 1) {
    return {
      reportCount: 1,
      latestStars,
      averageStars,
      direction: "unknown",
      summary: "这是第一份学习报告，后面多练几次就能看到走势。",
      recentReports,
    };
  }

  const previousAverage =
    recentReports
      .slice(1)
      .reduce((sum, item) => sum + item.overallStars, 0) /
    (recentReports.length - 1);
  const delta = latestStars - previousAverage;
  const direction =
    delta >= 0.4 ? "up" : delta <= -0.4 ? "down" : "steady";
  const summary =
    direction === "up"
      ? "最近这次比前几次更顺，继续沿着这个节奏练。"
      : direction === "down"
        ? "最近这次低一点，优先把报告里的一个改进点练稳。"
        : "最近几次整体比较稳定，可以开始追求更自然的表达。";

  return {
    reportCount: recentReports.length,
    latestStars,
    averageStars,
    direction,
    summary,
    recentReports,
  };
}

export function buildFeedbackReportPrompt(
  turns: FeedbackReportSourceTurn[],
  practiceContext?: ScenarioPracticeContext | null,
  practiceTarget?: ConversationPracticeTarget | null,
) {
  const requiredTurnSequences = turns.map((turn) => turn.sequence).join(", ");
  const practiceContextText =
    buildFeedbackReportPracticeContextText(practiceContext);
  const practiceTargetText =
    buildFeedbackReportPracticeTargetText(practiceTarget);
  const transcript = clipFromEnd(
    turns
      .map((turn) => {
        const liveText = turn.liveText?.trim()
          ? `\nLive transcript: ${turn.liveText.trim()}`
          : "";
        const turnQuality = formatVadQualityForPrompt(turn.vadMetadata);
        const qualityText = turnQuality ? `\nTurn quality: ${turnQuality}` : "";
        const agentPrompt = turn.agentPromptText?.trim()
          ? `\nPrevious agent turn: ${turn.agentPromptText.trim()}`
          : "";

        return `Turn ${turn.sequence}${agentPrompt}\nSTT transcript: ${turn.sttText.trim()}${liveText}${qualityText}`;
      })
      .join("\n\n"),
    MAX_REPORT_INPUT_CHARS,
  );

  return `You are generating a warm but direct coaching report after a spoken scenario role-play.

Audience: Chinese native speaker practicing spoken English.
${practiceContextText ? `\n${practiceContextText}\n` : ""}
${practiceTargetText ? `\n${practiceTargetText}\n` : ""}

Use one single pass to do internal turn alignment and the user-facing feedback report.

Alignment rules:
- Treat the STT transcript as the primary semantic source. It is usually better at reconstructing what the user meant.
- Treat the Live transcript as auxiliary evidence for split words, pauses, missing words, pronunciation, or fluency signals.
- If STT and Live differ, do not automatically skip. Prefer STT unless STT itself is unclear, empty, extremely short, or semantically unstable.
- Use nearby user turns as context. If a word or phrase is unstable but the user's likely intent is supported by this turn or adjacent user turns, you may create a soft suggestion.
- When a Previous agent turn is shown, use it only to understand whether the user's reply answered that specific question. Do not treat the agent text as user wording, and do not quote the agent text as something the user said.
- For soft suggestions, do not present the advice as a definite correction. Write the explanation in the style of "如果你想表达……，可以说……".
- If both sources may be wrong and context does not make the intent clear, do not make a strong correction. Mark the turn soft_suggestion_only only for a low-risk expression option, otherwise mark it ineligible.
- Turn quality is an internal VAD/audio boundary signal. If it includes long_turn, forced_end, boundary_uncertain, high_noise_floor, or low_speech_energy, treat the turn as lower confidence: use soft_suggestion_only or ineligible unless the intended wording is still very clear from STT, Live, and nearby context.
- You must return exactly ${turns.length} turnAssessment objects, one for every Turn number shown below.
- The turnAssessment sequence values must be exactly: [${requiredTurnSequences}].
- Never omit a turnAssessment because a turn has no issue, is simple, or has no suggestion. For a clear turn with no useful advice, use status "usable", semanticSource "stt_primary", feedbackEligibility "ineligible", and reason "no_actionable_issue".
- Do not use this report to create long-term memories, facts, preferences, personality labels, or medical/legal/financial conclusions.

Feedback rules:
- Only suggest improvements when the likely intended user wording is clear.
- Do not rank, shame, insult, or over-correct.
- Produce a concise coach report, not a score report.
- Do not return overallStars, dimensionRatings, trend, lineEdits, score details, badges, rankings, homework, or course-style sections.
- User-facing text must not mention ASR, STT, Live transcript, VAD, audio quality, transcript quality, evidence, confidence, source, audit, database, memory, adaptation, or model uncertainty.
- If scenario practice context is present, keep the detailed review about natural expression in that scene only.
- If an explicit practice target is present, center the report on that target expression and the user's next small attempt. Do not ignore it just because the transcript is short.
- If an explicit practice target is present, primaryFocus must say what to add before or after the target expression. Do not only ask the user to repeat the same sentence.
- If an explicit practice target is present, nextMicroTask should be a 2-sentence scene attempt that uses that target expression.
- sessionWin: one concrete thing the user already did in this conversation. Avoid empty praise.
- primaryFocus: exactly one highest-leverage thing to practice next when there is enough signal. Include why it matters and one target expression if useful.
- keyEpisodes: up to 2 moments. Use kind "keep" for a verified sentence worth keeping, "improve" for a verified sentence with a better version, or "pattern" for advice that does not quote a user sentence. Only include userText when it is a short exact excerpt from the user's transcript.
- takeawayExpressions: up to 3 reusable English expressions derived from this scene. Do not create a phrase bank or extra data object.
- nextMicroTask: one 30-90 second practice task with 2-3 success criteria.
- If the user mostly answered in ${practiceContextText ? "Chinese or their native language" : "Chinese"} during target-language practice, phrase it as a gentle next attempt, not as criticism. Prefer wording like "下次先试着用一句目标语言开口..." and avoid blunt copy like "你用中文回答了问题".
- If transcript evidence is thin, return fewer keyEpisodes and takeawayExpressions instead of inventing content. You may still provide a small sessionWin, primaryFocus, and nextMicroTask.
- Do not create or return self-introduction drafts, saved assets, networking phrase banks, rankings, badges, homework, or course-style sections.
- Do not write false permanent ability labels such as "你的英语水平是 4 星", "你是 B2", or "你的等级是...". Say "这次对话..." or "今天这段..." instead.
- If transcript evidence is too thin, leave specific quote-based fields null or empty rather than inventing performance.

For this request, "turnAssessments" is required and must contain exactly these sequence values: [${requiredTurnSequences}].

Return strict JSON only:
{
  "schemaVersion": "coach_report_v2",
  "quality": {
    "overall": "usable" | "no_clear_suggestions" | "low_confidence",
    "usableTurnCount": 0,
    "lowConfidenceTurnCount": 0,
    "skippedTurnCount": 0
  },
  "turnAssessments": [
    {
      "sequence": 1,
      "status": "usable" | "low_confidence" | "skipped",
      "semanticSource": "stt_primary" | "stt_with_live_fluency_signal" | "unclear",
      "feedbackEligibility": "eligible" | "soft_suggestion_only" | "ineligible",
      "reason": "short_internal_reason"
    }
  ],
  "sessionWin": {
    "title": "one concrete Chinese win title",
    "detailZh": "one short Chinese explanation"
  },
  "primaryFocus": {
    "title": "one Chinese focus title",
    "reasonZh": "why this matters in the scene, or null",
    "targetExpression": "one natural English target expression, or null"
  },
  "keyEpisodes": [
    {
      "kind": "keep" | "improve" | "pattern",
      "userText": "short exact user excerpt only when reliable, otherwise null",
      "betterText": "natural scenario version when kind is improve, otherwise null",
      "pattern": "short practice pattern when kind is pattern, otherwise null",
      "explanationZh": "one short Chinese coaching note"
    }
  ],
  "takeawayExpressions": [
    {
      "phrase": "natural English expression",
      "usageZh": "when to use it, in Chinese"
    }
  ],
  "nextMicroTask": {
    "title": "one short Chinese task title",
    "instructionZh": "one Chinese instruction for a 30-90 second practice",
    "successCriteria": ["2-3 short Chinese completion criteria"]
  }
}

Transcript:
${transcript}`;
}

function buildFeedbackReportPracticeTargetText(
  practiceTarget?: ConversationPracticeTarget | null,
) {
  if (!practiceTarget) {
    return "";
  }

  return [
    "Explicit practice target chosen by the user before this session:",
    `- Target expression: ${practiceTarget.targetExpression}`,
    `- Use case: ${practiceTarget.usageZh}`,
    practiceTarget.sourceScenarioLabel
      ? `- Original scene label: ${practiceTarget.sourceScenarioLabel}`
      : "",
    "Practice-target feedback rules:",
    "- This target is a speaking practice cue, not a user fact or ability label.",
    "- If the user tried the target, acknowledge that they brought the phrase into the conversation.",
    "- If the transcript is thin, still give one concrete next attempt around this target instead of a generic report.",
    "- Do not only repeat the target. Tell the user what specific sentence to put before or after it.",
  ]
    .filter(Boolean)
    .join("\n");
}

function addScenarioDetailedReviewFallback(
  report: ConversationFeedbackReport,
  {
    practiceContext,
    sourceTurns,
  }: {
    practiceContext?: ScenarioPracticeContext | null;
    sourceTurns?: FeedbackReportSourceTurn[];
  },
): ConversationFeedbackReport {
  if (!practiceContext || !sourceTurns?.length) {
    return report;
  }

  return {
    ...report,
    ...(report.whatWorked ? { whatWorked: report.whatWorked } : {}),
    ...(report.whatWasRough ? { whatWasRough: report.whatWasRough } : {}),
    ...(report.suggestedImprovement
      ? { suggestedImprovement: report.suggestedImprovement }
      : {}),
    ...(report.nextDrill ? { nextDrill: report.nextDrill } : {}),
    nextPractice: report.nextPractice ?? getFallbackNextPractice(practiceContext),
    ...(report.listeningFollowup
      ? { listeningFollowup: report.listeningFollowup }
      : {}),
  };
}

function getFallbackNextPractice(context: ScenarioPracticeContext) {
  if (context.mode === "custom_scene_pending") {
    return "下次先用一句中文说清场景，再练英文里的第一句开口。";
  }

  switch (context.scenarioId) {
    case "industry_event":
      return "下次练主动开场，然后接住对方一个追问。";
    case "work_meeting":
      return "下次练先说一个观点，再补一个简单理由。";
    case "job_interview":
      return "下次练回答一个追问，并用一个具体例子撑住。";
    case "travel_service":
      return "下次练先说明需求，再确认下一步怎么做。";
    case "client_conversation":
      return "下次练把方案说短一点，再约一个下一步。";
  }
}

function buildFeedbackReportPracticeContextText(
  practiceContext?: ScenarioPracticeContext | null,
) {
  if (!practiceContext) {
    return "";
  }

  const step =
    SCENARIO_PLAN_STEPS.find(
      (planStep) => planStep.value === practiceContext.currentStep,
    )?.promptGoal ?? SCENARIO_PLAN_STEPS[0].promptGoal;
  const profileChips = practiceContext.profileChips.length
    ? practiceContext.profileChips.join(", ")
    : "none";
  const resolvedSceneText =
    buildFeedbackReportResolvedSceneText(practiceContext);

  if (practiceContext.mode === "custom_scene_pending") {
    return `Custom scenario pending context:
- The user chose to describe a custom life/work scenario by voice.
- Profile chips: ${profileChips}
- Current practice step: ${step}
${resolvedSceneText ? `\n${resolvedSceneText}` : ""}

Practice-specific feedback rules:
- Keep the report conservative because the finalized custom scene is only in the transcript.
- Do not quote sensitive names, customer names, company names, internal projects, or private details as reusable content.
- Focus on natural expression and the next small speaking action.
- Keep the coach_report_v2 JSON schema. Do not add saved assets, rankings, badges, homework, score fields, or exam-style language.`;
  }

  const scenario = SCENARIO_PRESETS.find(
    (preset) => preset.id === practiceContext.scenarioId,
  );

  return `Scenario practice context:
- Scenario: ${scenario?.promptLabel ?? practiceContext.scenarioId}
- Role-play partner: ${scenario?.roleLabel ?? "friendly conversation partner"}
- User goal: ${scenario?.userGoal ?? "practice a realistic short conversation"}
- Profile chips: ${profileChips}
- Current practice step: ${step}
${resolvedSceneText ? `\n${resolvedSceneText}` : ""}

Practice-specific feedback rules:
- Prefer coaching notes that help the user sound natural in this scenario.
- Keep key episodes and takeaway expressions concrete enough to reuse, but do not invent missing company, client, project, travel, interview, or event details.
- If the user clearly answers a different question than the agent asked, mention it as an interaction improvement; do not shame the user.
- Keep the coach_report_v2 JSON schema. Do not add saved assets, rankings, badges, homework, score fields, or exam-style language.`;
}

function buildFeedbackReportResolvedSceneText(
  practiceContext: ScenarioPracticeContext,
) {
  if (!practiceContext.resolvedSceneLabelZh) {
    return "";
  }

  return [
    "Specific role-play scene:",
    `- Scene: ${practiceContext.resolvedSceneLabelZh}`,
    `- Role-play partner: ${practiceContext.resolvedPartnerRole ?? "friendly conversation partner"}`,
    `- User goal: ${practiceContext.resolvedUserGoalZh ?? "practice a realistic short conversation"}`,
    `- Scene summary: ${practiceContext.resolvedSceneSummaryZh ?? practiceContext.resolvedSceneLabelZh}`,
  ].join("\n");
}

function parseFeedbackReportJson(value: string): unknown {
  const stripped = stripJsonCodeFence(value);

  try {
    return JSON.parse(stripped) as unknown;
  } catch (error) {
    const extracted = extractJsonObject(stripped);

    if (!extracted || extracted === stripped) {
      throw error;
    }

    return JSON.parse(extracted) as unknown;
  }
}

function getRawSuggestions(value: unknown): ParsedSuggestionRecord[] {
  if (!value || typeof value !== "object") {
    return [];
  }

  const suggestions = (value as { suggestions?: unknown }).suggestions;

  return Array.isArray(suggestions)
    ? (suggestions as ParsedSuggestionRecord[])
    : [];
}

function getRawLineEdits(value: unknown): ParsedLineEditRecord[] {
  if (!value || typeof value !== "object") {
    return [];
  }

  const lineEdits =
    (value as { lineEdits?: unknown }).lineEdits ??
    (value as { line_edits?: unknown }).line_edits;

  return Array.isArray(lineEdits)
    ? (lineEdits as ParsedLineEditRecord[])
    : [];
}

function getRawTurnAssessments(value: unknown): ParsedTurnAssessmentRecord[] {
  if (!value || typeof value !== "object") {
    return [];
  }

  const turnAssessments = (value as { turnAssessments?: unknown })
    .turnAssessments;

  return Array.isArray(turnAssessments)
    ? (turnAssessments as ParsedTurnAssessmentRecord[])
    : [];
}

function getRecordValue(value: unknown, camelKey: string, snakeKey: string) {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  return record[camelKey] ?? record[snakeKey];
}

function isParsedCoachReportV2(value: unknown) {
  return (
    getRecordValue(value, "schemaVersion", "schema_version") ===
    COACH_REPORT_V2_SCHEMA_VERSION
  );
}

function parseCoachReportV2SessionWin(
  value: unknown,
): CoachReportV2SessionWin | null {
  const record = parseCoachReportV2Record(value);
  if (!record) {
    return null;
  }

  const title = parseCoachReportV2Text(record.title, 120);
  const detailZh = parseCoachReportV2Text(
    getRecordValue(record, "detailZh", "detail_zh") ??
      getRecordValue(record, "summaryZh", "summary_zh"),
    240,
  );

  if (!title || !detailZh) {
    return null;
  }

  return { title, detailZh };
}

function parseCoachReportV2PrimaryFocus(
  value: unknown,
): CoachReportV2PrimaryFocus | null {
  const record = parseCoachReportV2Record(value);
  if (!record) {
    return null;
  }

  const title = parseCoachReportV2Text(record.title, 120);
  const reasonZh = parseCoachReportV2Text(
    getRecordValue(record, "reasonZh", "reason_zh") ??
      getRecordValue(record, "whyItMattersZh", "why_it_matters_zh"),
    260,
  );
  const targetExpression = parseCoachReportV2Text(
    getRecordValue(record, "targetExpression", "target_expression"),
    220,
  );

  if (!title) {
    return null;
  }

  return {
    title,
    ...(reasonZh ? { reasonZh } : {}),
    ...(targetExpression ? { targetExpression } : {}),
  };
}

function parseCoachReportV2KeyEpisodes(
  value: unknown,
  sourceTurns: FeedbackReportSourceTurn[],
): {
  keyEpisodes: CoachReportV2KeyEpisode[];
  safety: CoachReportV2Safety;
} {
  if (!Array.isArray(value)) {
    return {
      keyEpisodes: [],
      safety: { matchedUserTextCount: 0, droppedUserTextCount: 0 },
    };
  }

  const transcriptIndex = buildTranscriptSpanIndex(sourceTurns);
  const hasTranscriptIndex = Boolean(transcriptIndex);
  const safety: CoachReportV2Safety = {
    matchedUserTextCount: 0,
    droppedUserTextCount: 0,
  };
  const seen = new Set<string>();
  const keyEpisodes: CoachReportV2KeyEpisode[] = [];

  for (const item of value) {
    const parsed = parseCoachReportV2KeyEpisode(item);
    if (!parsed) {
      continue;
    }

    const userText = parsed.userText;
    let keyEpisode: CoachReportV2KeyEpisode | null = parsed;

    if (userText) {
      if (hasTranscriptIndex && isUserTextInTranscript(userText, transcriptIndex)) {
        safety.matchedUserTextCount += 1;
        keyEpisode = { ...parsed, userTextVerified: true };
      } else if (!hasTranscriptIndex && parsed.userTextVerified) {
        keyEpisode = parsed;
      } else {
        safety.droppedUserTextCount += 1;
        keyEpisode = downgradeKeyEpisodeToPattern(parsed);
      }
    }

    if (!keyEpisode) {
      continue;
    }

    const dedupeKey = normalizeForComparison(
      [
        keyEpisode.kind,
        keyEpisode.userText,
        keyEpisode.betterText,
        keyEpisode.pattern,
        keyEpisode.explanationZh,
      ]
        .filter(Boolean)
        .join(" "),
    );

    if (!dedupeKey || seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    keyEpisodes.push(keyEpisode);

    if (keyEpisodes.length >= 2) {
      break;
    }
  }

  return { keyEpisodes, safety };
}

function parseCoachReportV2KeyEpisode(
  value: unknown,
): CoachReportV2KeyEpisode | null {
  const record = parseCoachReportV2Record(value);
  if (!record) {
    return null;
  }

  const kind = parseCoachReportV2KeyEpisodeKind(
    record.kind ?? record.type ?? record.action,
  );
  const userText = parseCoachReportV2Text(
    getRecordValue(record, "userText", "user_text"),
    240,
  );
  const userTextVerified =
    getRecordValue(record, "userTextVerified", "user_text_verified") === true;
  const betterText = parseCoachReportV2Text(
    getRecordValue(record, "betterText", "better_text"),
    280,
  );
  const pattern = parseCoachReportV2Text(
    record.pattern ??
      getRecordValue(record, "patternZh", "pattern_zh") ??
      record.title,
    180,
  );
  const explanationZh = parseCoachReportV2Text(
    getRecordValue(record, "explanationZh", "explanation_zh") ??
      record.explanation,
    320,
  );

  if (!explanationZh) {
    return null;
  }

  const resolvedKind =
    kind ?? (pattern && !userText ? "pattern" : betterText ? "improve" : "keep");

  if (resolvedKind === "keep" && !userText) {
    return null;
  }

  if (resolvedKind === "improve" && !betterText && !pattern) {
    return null;
  }

  if (resolvedKind === "pattern" && !pattern && !betterText) {
    return null;
  }

  return {
    kind: resolvedKind,
    ...(userText ? { userText } : {}),
    ...(userText && userTextVerified ? { userTextVerified: true } : {}),
    ...(betterText ? { betterText } : {}),
    ...(pattern ? { pattern } : {}),
    explanationZh,
  };
}

function downgradeKeyEpisodeToPattern(
  episode: CoachReportV2KeyEpisode,
): CoachReportV2KeyEpisode | null {
  const pattern = episode.pattern ?? episode.betterText;

  if (!pattern) {
    return null;
  }

  return {
    kind: "pattern",
    pattern,
    ...(episode.betterText ? { betterText: episode.betterText } : {}),
    explanationZh: episode.explanationZh,
  };
}

function parseCoachReportV2TakeawayExpressions(
  value: unknown,
): CoachReportV2TakeawayExpression[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const expressions: CoachReportV2TakeawayExpression[] = [];

  for (const item of value) {
    const record = parseCoachReportV2Record(item);
    if (!record) {
      continue;
    }

    const phrase = parseCoachReportV2Text(record.phrase ?? record.expression, 220);
    const usageZh = parseCoachReportV2Text(
      getRecordValue(record, "usageZh", "usage_zh") ??
        getRecordValue(record, "sceneZh", "scene_zh"),
      240,
    );
    const dedupeKey = phrase ? normalizeForComparison(phrase) : "";

    if (!phrase || !usageZh || !dedupeKey || seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    expressions.push({ phrase, usageZh });

    if (expressions.length >= 3) {
      break;
    }
  }

  return expressions;
}

function parseCoachReportV2NextMicroTask(
  value: unknown,
): CoachReportV2NextMicroTask | null {
  const record = parseCoachReportV2Record(value);
  if (!record) {
    return null;
  }

  const title = parseCoachReportV2Text(record.title, 140);
  const instructionZh = parseCoachReportV2Text(
    getRecordValue(record, "instructionZh", "instruction_zh") ??
      record.instruction,
    320,
  );
  const successCriteria = parseCoachReportV2TextArray(
    getRecordValue(record, "successCriteria", "success_criteria"),
    3,
    160,
  );

  if (!title || !instructionZh) {
    return null;
  }

  return {
    title,
    instructionZh,
    successCriteria,
  };
}

function buildCoachReportV2FallbackMicroTask({
  primaryFocus,
  sessionWin,
  takeawayExpressions,
}: {
  primaryFocus: CoachReportV2PrimaryFocus | null;
  sessionWin: CoachReportV2SessionWin | null;
  takeawayExpressions: CoachReportV2TakeawayExpression[];
}): CoachReportV2NextMicroTask | null {
  if (!primaryFocus && !sessionWin && !takeawayExpressions.length) {
    return null;
  }

  const targetExpression =
    primaryFocus?.targetExpression ?? takeawayExpressions[0]?.phrase;

  return {
    title: primaryFocus?.title ?? "先用一句目标语言开口",
    instructionZh: targetExpression
      ? `下一轮先把这句说顺，再放进一个真实场景里：${targetExpression}`
      : "下一轮先用一句目标语言开口，再补一句原因或需求。",
    successCriteria: targetExpression
      ? ["完整说出目标表达", "补一句你的具体场景", "保持 30-90 秒内完成"]
      : ["先用目标语言开口", "只练一个表达动作", "保持 30-90 秒内完成"],
  };
}

function parseCoachReportV2TextArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
) {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of value) {
    const text = parseCoachReportV2Text(item, maxLength);
    const dedupeKey = text ? normalizeForComparison(text) : "";

    if (!text || !dedupeKey || seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    result.push(text);

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}

function parseCoachReportV2Record(
  value: unknown,
): ParsedCoachReportV2ObjectRecord | null {
  return value && typeof value === "object"
    ? (value as ParsedCoachReportV2ObjectRecord)
    : null;
}

function parseCoachReportV2KeyEpisodeKind(
  value: unknown,
): CoachReportV2KeyEpisodeKind | null {
  return typeof value === "string" &&
    VALID_KEY_EPISODE_KINDS.has(value as CoachReportV2KeyEpisodeKind)
    ? (value as CoachReportV2KeyEpisodeKind)
    : null;
}

function parseCoachReportV2Text(value: unknown, maxLength: number) {
  const text = parseCoachingFeedbackText(value, maxLength);
  if (!text || hasInternalReportTerm(text)) {
    return null;
  }

  return text;
}

function hasInternalReportTerm(text: string) {
  return /\b(?:asr|stt|vad|evidence|confidence|source|audit|database|memory|adaptation|transcript quality|audio quality)\b/i.test(
    text,
  ) ||
    /(?:证据|置信度|来源|审计|数据库|记忆字段|适配字段|转录质量|音频质量)/.test(
      text,
    );
}

function buildTranscriptSpanIndex(sourceTurns: FeedbackReportSourceTurn[]) {
  const chunks = sourceTurns
    .flatMap((turn) => [turn.sttText, turn.liveText ?? ""])
    .map(normalizeTranscriptSpan)
    .filter(Boolean);

  return chunks.join(" ");
}

function isUserTextInTranscript(userText: string, transcriptIndex: string) {
  const normalizedUserText = normalizeTranscriptSpan(userText);

  if (!transcriptIndex || normalizedUserText.length < 8) {
    return false;
  }

  return transcriptIndex.includes(normalizedUserText);
}

function normalizeTranscriptSpan(value: string) {
  return value
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^a-z0-9\u4e00-\u9fff']+/g, " ")
    .replace(/\b(i|you|we|they|he|she|it)'(m|re|ve|ll|d|s)\b/g, "$1 $2")
    .replace(/\b(can|do|does|did|is|are|was|were|have|has|had|would|could|should|will|won)'t\b/g, "$1 not")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSuggestion(
  record: ParsedSuggestionRecord,
): FeedbackReportSuggestion | null {
  if (!record || typeof record !== "object") {
    return null;
  }

  const category = parseCategory(record.category);
  const userText = parseCoachingFeedbackText(
    record.user_text ?? record.userText,
    220,
  );
  const betterText = parseCoachingFeedbackText(
    record.better_text ?? record.betterText,
    260,
  );
  const explanationZh = parseCoachingFeedbackText(
    record.explanation_zh ?? record.explanationZh,
    360,
  );

  if (!category || !userText || !betterText || !explanationZh) {
    return null;
  }

  if (normalizeForComparison(userText) === normalizeForComparison(betterText)) {
    return null;
  }

  return {
    category,
    userText,
    betterText,
    explanationZh,
  };
}

function parseLineEdit(record: ParsedLineEditRecord): FeedbackReportLineEdit | null {
  if (!record || typeof record !== "object") {
    return null;
  }

  const userText = parseCoachingFeedbackText(
    record.user_text ?? record.userText,
    220,
  );
  const betterText = parseCoachingFeedbackText(
    record.better_text ?? record.betterText,
    280,
  );
  const explanationZh = parseCoachingFeedbackText(
    record.explanation_zh ?? record.explanationZh,
    360,
  );

  if (!userText || !betterText || !explanationZh) {
    return null;
  }

  if (normalizeForComparison(userText) === normalizeForComparison(betterText)) {
    return null;
  }

  return {
    userText,
    betterText,
    explanationZh,
  };
}

function parseTurnAssessment(
  record: ParsedTurnAssessmentRecord,
): FeedbackTurnAssessment | null {
  if (!record || typeof record !== "object") {
    return null;
  }

  const sequence = parseCount(record.sequence);
  const status = parseTurnStatus(record.status);
  const semanticSource = parseSemanticSource(
    record.semanticSource ?? record.semantic_source,
  );
  const feedbackEligibility = parseFeedbackEligibility(
    record.feedbackEligibility ?? record.feedback_eligibility,
  );
  const reason = parseShortText(record.reason, 80);

  if (
    sequence == null ||
    !status ||
    !semanticSource ||
    !feedbackEligibility ||
    !reason
  ) {
    return null;
  }

  return {
    sequence,
    status,
    semanticSource,
    feedbackEligibility,
    reason,
  };
}

function parseQuality(value: unknown): FeedbackReportQuality | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const quality = (value as { quality?: unknown }).quality;
  if (!quality || typeof quality !== "object") {
    return null;
  }

  const record = quality as Record<string, unknown>;
  const overall = parseQualityOverall(record.overall);
  const usableTurnCount = parseCount(record.usableTurnCount);
  const lowConfidenceTurnCount = parseCount(record.lowConfidenceTurnCount);
  const skippedTurnCount = parseCount(record.skippedTurnCount);

  if (
    !overall ||
    usableTurnCount == null ||
    lowConfidenceTurnCount == null ||
    skippedTurnCount == null
  ) {
    return null;
  }

  return {
    overall,
    usableTurnCount,
    lowConfidenceTurnCount,
    skippedTurnCount,
  };
}

function normalizeTurnAssessments({
  expectedSequences,
  parsedTurnAssessments,
}: {
  expectedSequences?: number[];
  parsedTurnAssessments: FeedbackTurnAssessment[];
}): FeedbackTurnAssessment[] {
  if (!expectedSequences?.length) {
    return parsedTurnAssessments;
  }

  const parsedBySequence = new Map(
    parsedTurnAssessments.map((assessment) => [assessment.sequence, assessment]),
  );

  return expectedSequences.map((sequence) => {
    const fallbackAssessment: FeedbackTurnAssessment = {
      sequence,
      status: "usable",
      semanticSource: "stt_primary",
      feedbackEligibility: "ineligible",
      reason: "not_assessed_by_model",
    };

    return parsedBySequence.get(sequence) ?? fallbackAssessment;
  });
}

function buildFallbackFeedbackReport(
  expectedSequences: number[],
): ConversationFeedbackReport {
  const turnAssessments = normalizeTurnAssessments({
    expectedSequences,
    parsedTurnAssessments: [],
  });

  if (!turnAssessments.length) {
    return { suggestions: [] };
  }

  return {
    schemaVersion: FEEDBACK_ALIGNMENT_SCHEMA_VERSION,
    quality: buildQualityFromAssessments(turnAssessments, 0),
    turnAssessments,
    suggestions: [],
  };
}

function buildFallbackFeedbackReportForResponse(
  options: ParseFeedbackReportOptions,
  expectedSequences: number[],
) {
  return (
    buildFallbackCoachReportV2(options, expectedSequences) ??
    addScenarioDetailedReviewFallback(
      buildFallbackFeedbackReport(expectedSequences),
      options,
    )
  );
}

function buildFallbackCoachReportV2(
  options: ParseFeedbackReportOptions,
  expectedSequences: number[],
): ConversationFeedbackReport | null {
  const sourceTurns = options.sourceTurns?.filter((turn) =>
    turn.sttText.trim(),
  );

  if (!sourceTurns?.length) {
    return null;
  }

  const turnAssessments = normalizeTurnAssessments({
    expectedSequences,
    parsedTurnAssessments: [],
  });

  if (!turnAssessments.length) {
    return null;
  }

  const sessionWin = buildFallbackCoachReportV2SessionWin(
    options.practiceTarget,
  );
  const primaryFocus = buildFallbackCoachReportV2PrimaryFocus(
    options.practiceContext,
    options.practiceTarget,
  );
  const takeawayExpressions = buildFallbackCoachReportV2Takeaways(
    options.practiceContext,
    options.practiceTarget,
  );
  const nextMicroTask = options.practiceTarget
    ? buildPracticeTargetMicroTask(options.practiceTarget, primaryFocus)
    : buildCoachReportV2FallbackMicroTask({
        primaryFocus,
        sessionWin,
        takeawayExpressions,
      });

  return {
    schemaVersion: COACH_REPORT_V2_SCHEMA_VERSION,
    quality: buildQualityFromAssessments(turnAssessments, 0),
    turnAssessments,
    sessionWin,
    primaryFocus,
    ...(takeawayExpressions.length ? { takeawayExpressions } : {}),
    ...(nextMicroTask ? { nextMicroTask } : {}),
    suggestions: [],
  };
}

function buildFallbackCoachReportV2SessionWin(
  practiceTarget?: ConversationPracticeTarget | null,
): CoachReportV2SessionWin {
  if (practiceTarget) {
    return buildPracticeTargetSessionWin(practiceTarget);
  }

  return {
    title: "你已经把这一轮接住了",
    detailZh:
      "这次有几句可用英文，我先给你一个下一轮能马上练的小动作。",
  };
}

function buildFallbackCoachReportV2PrimaryFocus(
  practiceContext?: ScenarioPracticeContext | null,
  practiceTarget?: ConversationPracticeTarget | null,
): CoachReportV2PrimaryFocus {
  if (practiceTarget) {
    return buildPracticeTargetPrimaryFocus(practiceTarget);
  }

  if (!practiceContext) {
    return {
      title: "先把一句完整英文说稳",
      reasonZh: "这轮报告内容还不够稳定，下一轮先抓一个最小表达动作。",
    };
  }

  if (practiceContext.mode === "custom_scene_pending") {
    return {
      title: "先把场景和需求说成一句英文",
      reasonZh: "自定义场景里，先让对方听懂你想练什么最重要。",
      targetExpression: "I want to practice a situation where...",
    };
  }

  switch (practiceContext.scenarioId) {
    case "industry_event":
      return {
        title: "先用一句话打开话题",
        reasonZh: "活动交流里，开场越短，对方越容易接住。",
        targetExpression: "Hi, I am here to learn more about...",
      };
    case "work_meeting":
      return {
        title: "先说观点，再补一个理由",
        reasonZh: "会议里这样更容易让别人跟上你的意思。",
        targetExpression: "I think we should... because...",
      };
    case "job_interview":
      return {
        title: "先回答问题，再补一个具体例子",
        reasonZh: "面试里具体例子会让回答更可信。",
        targetExpression: "One example is...",
      };
    case "travel_service":
      return getTravelServiceFallbackPrimaryFocus(practiceContext);
    case "client_conversation":
      return {
        title: "先把需求说短，再约下一步",
        reasonZh: "客户沟通里，短句更容易推进对话。",
        targetExpression: "Could we agree on the next step?",
      };
  }
}

function buildFallbackCoachReportV2Takeaways(
  practiceContext?: ScenarioPracticeContext | null,
  practiceTarget?: ConversationPracticeTarget | null,
) {
  if (practiceTarget) {
    return buildPracticeTargetTakeaways(practiceTarget);
  }

  if (!practiceContext || practiceContext.mode === "custom_scene_pending") {
    return [];
  }

  switch (practiceContext.scenarioId) {
    case "industry_event":
      return [
        { phrase: "What brought you here today?", usageZh: "活动开场时问对方来意。" },
        { phrase: "I work on...", usageZh: "简单介绍自己正在做什么。" },
      ];
    case "work_meeting":
      return [
        { phrase: "I think we should...", usageZh: "会议里先表达观点。" },
        { phrase: "The reason is...", usageZh: "补一个简单理由。" },
      ];
    case "job_interview":
      return [
        { phrase: "One example is...", usageZh: "面试里补具体例子。" },
        { phrase: "What I learned was...", usageZh: "说明经验带来的成长。" },
      ];
    case "travel_service":
      return getTravelServiceFallbackTakeaways(practiceContext);
    case "client_conversation":
      return [
        { phrase: "Here is the main idea.", usageZh: "先把方案说短时。" },
        { phrase: "Could we decide the next step?", usageZh: "推进下一步时。" },
      ];
  }
}

function applyPracticeTargetToCoachReportV2(
  report: ConversationFeedbackReport,
  practiceTarget?: ConversationPracticeTarget | null,
): ConversationFeedbackReport {
  if (!practiceTarget) {
    return report;
  }

  const targetTakeaways = ensurePracticeTargetTakeaway(
    report.takeawayExpressions,
    practiceTarget,
  );
  const shouldReplaceThinReport =
    !isPracticeTargetMentionedInReport(report, practiceTarget.targetExpression) ||
    isThinPracticeTargetReport(report, practiceTarget);

  if (!shouldReplaceThinReport) {
    return {
      ...report,
      takeawayExpressions: targetTakeaways,
      nextMicroTask:
        report.nextMicroTask ??
        buildCoachReportV2FallbackMicroTask({
          primaryFocus: report.primaryFocus ?? null,
          sessionWin: report.sessionWin ?? null,
          takeawayExpressions: targetTakeaways,
        }) ??
        undefined,
    };
  }

  const sessionWin = buildPracticeTargetSessionWin(practiceTarget);
  const primaryFocus = buildPracticeTargetPrimaryFocus(practiceTarget);
  const enrichedTakeaways = buildPracticeTargetTakeaways(practiceTarget);
  const nextMicroTask = buildPracticeTargetMicroTask(
    practiceTarget,
    primaryFocus,
  );

  return {
    ...report,
    sessionWin,
    primaryFocus,
    takeawayExpressions: enrichedTakeaways,
    nextMicroTask,
  };
}

function buildPracticeTargetSessionWin(
  practiceTarget: ConversationPracticeTarget,
): CoachReportV2SessionWin {
  const detailZh = isThisReferenceTarget(practiceTarget.targetExpression)
    ? `这轮目标是 ${practiceTarget.targetExpression}。你已经把它带回来了，下一步要先说清 this 指的是哪件事。`
    : `这轮目标是 ${practiceTarget.targetExpression}。你已经把它带回来了，下一步要把它放进一个具体场景里。`;

  return {
    title: "你已经把保存的句子带回对话了",
    detailZh,
  };
}

function buildPracticeTargetPrimaryFocus(
  practiceTarget: ConversationPracticeTarget,
): CoachReportV2PrimaryFocus {
  const sceneLabel = practiceTarget.sourceScenarioLabel?.trim();
  const targetExpression = buildPracticeTargetExampleExpression(practiceTarget);

  if (isThisReferenceTarget(practiceTarget.targetExpression)) {
    return {
      title: "先把 this 指的事情说出来",
      reasonZh: sceneLabel
        ? `${sceneLabel}里，this 前面要先有一个具体需求，对方才知道要帮哪件事。`
        : "this 前面要先有一个具体需求，对方才知道要帮哪件事。",
      targetExpression,
    };
  }

  return {
    title: "给目标句补一句具体场景",
    reasonZh: sceneLabel
      ? `${sceneLabel}里，目标句前后要有一点上下文，对方才知道怎么接。`
      : "目标句前后要有一点上下文，对方才知道怎么接。",
    targetExpression,
  };
}

function buildPracticeTargetTakeaways(
  practiceTarget: ConversationPracticeTarget,
): CoachReportV2TakeawayExpression[] {
  const sceneLabel = practiceTarget.sourceScenarioLabel?.trim();
  const targetKey = normalizeForComparison(practiceTarget.targetExpression);
  const expressions: CoachReportV2TakeawayExpression[] = [
    {
      phrase: practiceTarget.targetExpression,
      usageZh: practiceTarget.usageZh,
    },
  ];
  const starter = buildPracticeTargetStarterExpression(practiceTarget);

  if (normalizeForComparison(starter) !== targetKey) {
    expressions.push({
      phrase: starter,
      usageZh: sceneLabel
        ? `在${sceneLabel}里先说明具体需求时。`
        : "先说明具体需求时。",
    });
  }

  if (targetKey !== normalizeForComparison("What should I do next?")) {
    expressions.push({
      phrase: "What should I do next?",
      usageZh: sceneLabel
        ? `在${sceneLabel}里确认下一步时。`
        : "确认下一步时。",
    });
  }

  return expressions.slice(0, 3);
}

function buildPracticeTargetMicroTask(
  practiceTarget: ConversationPracticeTarget,
  primaryFocus: CoachReportV2PrimaryFocus,
): CoachReportV2NextMicroTask {
  const example = primaryFocus.targetExpression ?? practiceTarget.targetExpression;

  return {
    title: isThisReferenceTarget(practiceTarget.targetExpression)
      ? "先说具体需求，再接目标句"
      : "把目标句放进两句话里",
    instructionZh: `下一轮用两句话完成：${example} 先说清具体事情，再接目标句。`,
    successCriteria: [
      "先说一个具体需求",
      `接上 ${practiceTarget.targetExpression}`,
      "保持 30-90 秒内完成",
    ],
  };
}

function isThinPracticeTargetReport(
  report: ConversationFeedbackReport,
  practiceTarget: ConversationPracticeTarget,
) {
  const targetKey = normalizeForComparison(practiceTarget.targetExpression);
  const takeawayCount = report.takeawayExpressions?.length ?? 0;
  const hasKeyEpisodes = Boolean(report.keyEpisodes?.length);
  const primaryFocusText = [
    report.primaryFocus?.title,
    report.primaryFocus?.reasonZh,
    report.nextMicroTask?.title,
    report.nextMicroTask?.instructionZh,
  ]
    .filter(Boolean)
    .join(" ");
  const isGenericFocus =
    /完整说出来|目标句说稳|一句完整英文|目标语言开口|最小表达动作/.test(
      primaryFocusText,
    );
  const isTargetOnlyFocus =
    targetKey &&
    report.primaryFocus?.targetExpression &&
    normalizeForComparison(report.primaryFocus.targetExpression) === targetKey;

  return !hasKeyEpisodes && (takeawayCount <= 1 || isGenericFocus || isTargetOnlyFocus);
}

function buildPracticeTargetExampleExpression(
  practiceTarget: ConversationPracticeTarget,
) {
  const starter = buildPracticeTargetStarterExpression(practiceTarget);
  const target = practiceTarget.targetExpression;

  if (isThisReferenceTarget(target)) {
    return `${starter} ${target}`;
  }

  return target;
}

function buildPracticeTargetStarterExpression(
  practiceTarget: ConversationPracticeTarget,
) {
  const sceneText = [
    practiceTarget.sourceScenarioLabel,
    practiceTarget.usageZh,
  ]
    .filter(Boolean)
    .join(" ");

  if (/咖啡|咖啡厅|点单|餐厅|cafe|coffee|order/i.test(sceneText)) {
    return "I would like to order a latte.";
  }

  if (/机场|登机|航班|登机口|airport|flight|gate/i.test(sceneText)) {
    return "I need to find my gate.";
  }

  if (/酒店|换房|房间|hotel|room/i.test(sceneText)) {
    return "I would like to change rooms.";
  }

  if (/会议|工作|meeting|work/i.test(sceneText)) {
    return "I would like to clarify one point.";
  }

  if (/客户|client/i.test(sceneText)) {
    return "I would like to confirm the next step.";
  }

  return "I would like to...";
}

function isThisReferenceTarget(targetExpression: string) {
  return /\bthis\b/i.test(targetExpression);
}

function ensurePracticeTargetTakeaway(
  takeawayExpressions: CoachReportV2TakeawayExpression[] | undefined,
  practiceTarget: ConversationPracticeTarget,
) {
  const targetKey = normalizeForComparison(practiceTarget.targetExpression);
  const existing = takeawayExpressions ?? [];

  if (
    existing.some((item) => normalizeForComparison(item.phrase) === targetKey)
  ) {
    return existing;
  }

  return [
    {
      phrase: practiceTarget.targetExpression,
      usageZh: practiceTarget.usageZh,
    },
    ...existing,
  ].slice(0, 3);
}

function isPracticeTargetMentionedInReport(
  report: ConversationFeedbackReport,
  targetExpression: string,
) {
  const targetKey = normalizeForComparison(targetExpression);

  if (!targetKey) {
    return false;
  }

  return getCoachReportSearchTexts(report).some((text) =>
    normalizeForComparison(text).includes(targetKey),
  );
}

function getCoachReportSearchTexts(report: ConversationFeedbackReport) {
  return [
    report.sessionWin?.title,
    report.sessionWin?.detailZh,
    report.primaryFocus?.title,
    report.primaryFocus?.reasonZh,
    report.primaryFocus?.targetExpression,
    ...(report.keyEpisodes ?? []).flatMap((item) => [
      item.userText,
      item.betterText,
      item.pattern,
      item.explanationZh,
    ]),
    ...(report.takeawayExpressions ?? []).flatMap((item) => [
      item.phrase,
      item.usageZh,
    ]),
    report.nextMicroTask?.title,
    report.nextMicroTask?.instructionZh,
    ...(report.nextMicroTask?.successCriteria ?? []),
  ].filter((text): text is string => Boolean(text));
}

function getTravelServiceFallbackPrimaryFocus(
  practiceContext: ScenarioPracticeContext,
): CoachReportV2PrimaryFocus {
  const sceneLabel = getResolvedSceneLabel(practiceContext);

  if (sceneLabel) {
    return {
      title: "先把具体需求说清楚，再确认下一步",
      reasonZh: `${sceneLabel}里，对方需要先听懂你要什么，再确认下一步。`,
      targetExpression: "I would like to... Could you help me with this?",
    };
  }

  return {
    title: "先说清你要找什么，再请对方帮忙",
    reasonZh: "旅行服务场景变化很多，先把需求说清，对方才知道怎么帮你。",
    targetExpression: "Could you help me find...?",
  };
}

function getTravelServiceFallbackTakeaways(
  practiceContext: ScenarioPracticeContext,
) {
  const sceneLabel = getResolvedSceneLabel(practiceContext);

  if (sceneLabel) {
    return [
      { phrase: "I would like to...", usageZh: `在${sceneLabel}里先说明需求时。` },
      { phrase: "Could you help me with this?", usageZh: `在${sceneLabel}里请对方帮忙时。` },
      { phrase: "What should I do next?", usageZh: `在${sceneLabel}里确认下一步时。` },
    ];
  }

  return [
    { phrase: "Could you help me find...?", usageZh: "请对方帮你找地点或服务时。" },
    { phrase: "Where should I go next?", usageZh: "确认下一步该去哪里时。" },
    { phrase: "Could you check this for me?", usageZh: "请对方帮你确认信息时。" },
  ];
}

function getResolvedSceneLabel(practiceContext: ScenarioPracticeContext) {
  return practiceContext.resolvedSceneLabelZh?.trim() || null;
}

function buildQualityFromAssessments(
  turnAssessments: FeedbackTurnAssessment[],
  suggestionCount: number,
): FeedbackReportQuality {
  const usableTurnCount = turnAssessments.filter(
    (assessment) => assessment.status === "usable",
  ).length;
  const lowConfidenceTurnCount = turnAssessments.filter(
    (assessment) => assessment.status === "low_confidence",
  ).length;
  const skippedTurnCount = turnAssessments.filter(
    (assessment) => assessment.status === "skipped",
  ).length;
  const overall: FeedbackReportQualityOverall = suggestionCount
    ? "usable"
    : lowConfidenceTurnCount > 0 || skippedTurnCount > usableTurnCount
      ? "low_confidence"
      : "no_clear_suggestions";

  return {
    overall,
    usableTurnCount,
    lowConfidenceTurnCount,
    skippedTurnCount,
  };
}

function getExpectedSequences(options: ParseFeedbackReportOptions) {
  return (options.expectedSequences ?? []).slice(
    0,
    options.maxTurnAssessments ?? MAX_REPORT_TURNS,
  );
}

function parseCategory(value: unknown): FeedbackSuggestionCategory | null {
  return typeof value === "string" && VALID_CATEGORIES.has(value as FeedbackSuggestionCategory)
    ? (value as FeedbackSuggestionCategory)
    : null;
}

function parseQualityOverall(value: unknown): FeedbackReportQualityOverall | null {
  return typeof value === "string" &&
    VALID_QUALITY_OVERALLS.has(value as FeedbackReportQualityOverall)
    ? (value as FeedbackReportQualityOverall)
    : null;
}

function parseTurnStatus(value: unknown): FeedbackTurnAssessmentStatus | null {
  return typeof value === "string" &&
    VALID_TURN_STATUSES.has(value as FeedbackTurnAssessmentStatus)
    ? (value as FeedbackTurnAssessmentStatus)
    : null;
}

function parseSemanticSource(value: unknown): FeedbackTurnSemanticSource | null {
  return typeof value === "string" &&
    VALID_SEMANTIC_SOURCES.has(value as FeedbackTurnSemanticSource)
    ? (value as FeedbackTurnSemanticSource)
    : null;
}

function parseFeedbackEligibility(value: unknown): FeedbackTurnEligibility | null {
  return typeof value === "string" &&
    VALID_FEEDBACK_ELIGIBILITIES.has(value as FeedbackTurnEligibility)
    ? (value as FeedbackTurnEligibility)
    : null;
}

function parseCount(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return Math.max(0, Math.floor(value));
}

function parseListeningFollowup(value: unknown) {
  return parseCoachingFeedbackText(value, 360);
}

function parseStarRating(value: unknown): FeedbackStarRating | null {
  const numericValue =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.trim())
        : Number.NaN;

  if (!Number.isFinite(numericValue)) {
    return null;
  }

  const rating = Math.round(numericValue);
  return rating >= 1 && rating <= 5 ? (rating as FeedbackStarRating) : null;
}

function parseDimensionRatings(value: unknown): FeedbackDimensionRatings | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const result: FeedbackDimensionRatings = {};

  for (const key of FEEDBACK_DIMENSION_KEYS) {
    const raw = record[key] as ParsedDimensionRatingRecord | undefined;
    if (!raw || typeof raw !== "object") {
      continue;
    }

    const stars = parseStarRating(raw.stars);
    const summary = parseCoachingFeedbackText(raw.summary, 180);

    if (stars && summary) {
      result[key] = { stars, summary };
    }
  }

  return Object.keys(result).length ? result : null;
}

function parseCoachingTextArray(
  value: unknown,
  maxItems: number,
  maxLength: number,
) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => parseCoachingFeedbackText(item, maxLength))
    .filter((item): item is string => Boolean(item))
    .slice(0, maxItems);
}

function parseCoachingFeedbackText(value: unknown, maxLength: number) {
  const text = parseShortText(value, maxLength);
  if (!text) {
    return null;
  }

  if (hasUnsafeCoachingFeedbackText(text)) {
    return null;
  }

  return text;
}

function hasUnsafeCoachingFeedbackText(text: string) {
  return (
    /\b(?:stupid|idiot|useless|hopeless|terrible|awful|pathetic|ranking|ranked)\b/i.test(
      text,
    ) ||
    /(?:排名|排行榜|倒数|淘汰|失败者|很差劲|太差劲|太差了|没救|羞耻|羞辱|笨|蠢|废物|永久水平|能力等级|英语水平是\s*\d+\s*星|你的等级是|错误数量)/.test(
      text,
    )
  );
}

function parseShortText(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

function normalizeForComparison(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
}

function stripJsonCodeFence(value: string) {
  const trimmed = value.trim();
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function extractJsonObject(value: string) {
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");

  if (start < 0 || end <= start) {
    return "";
  }

  return value.slice(start, end + 1);
}

function clipFromEnd(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return value.slice(value.length - maxLength);
}

function formatVadQualityForPrompt(metadata?: UserTurnVadMetadata) {
  if (!metadata) {
    return "";
  }

  const parts = [
    `speechDurationMs=${metadata.speechDurationMs}`,
    `leadingPrerollMs=${metadata.leadingPrerollMs}`,
    `trailingPostrollMs=${metadata.trailingPostrollMs}`,
    `noiseFloorRms=${metadata.noiseFloorRms}`,
    `averageSpeechRms=${metadata.averageSpeechRms}`,
    `peak=${metadata.peak}`,
  ];

  if (metadata.qualityFlags.length) {
    parts.push(`qualityFlags=${metadata.qualityFlags.join(",")}`);
  } else {
    parts.push("qualityFlags=none");
  }

  return parts.join("; ");
}
