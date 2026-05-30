import { GoogleGenAI } from "@google/genai";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentIdentity, type AuthenticatedIdentity } from "@/lib/auth";
import {
  extractUserFactCandidates,
  filterUserFactCandidatesByTombstones,
  getInjectableSessionSummary,
  isHardFactLikeText,
  isMemoryProbeText,
  makeFactTombstoneKey,
  normalizeFactTombstoneValue,
  normalizeFactSourceText,
  preferSttTranscriptRowsForFacts,
  shouldReviewUserFactCandidate,
  type UserFactCandidate,
} from "@/lib/memory-facts";
import {
  dedupeSoftMemoryCandidates,
  extractHeuristicSoftMemoryCandidates,
  isUnsafeSoftMemorySummary,
  makeTombstoneKey,
  mergeSoftMemorySnapshot,
  parseSoftMemoryExtractionResponse,
  screenSoftMemoryCandidates,
  type SoftContinuityMemory,
  type SoftMemoryCandidate,
  type SoftMemoryType,
} from "@/lib/memory-rules";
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
  type AdaptationRejection,
  type AdaptationStatus,
  type ErrorPatternCandidate,
  type ErrorPatternCategory,
  type PromptStyleAdaptationSignal,
  type PromptStyleAdaptationSignalCandidate,
  type RecastErrorPattern,
  type RecastErrorPatternCandidate,
  type StyleSignalCandidate,
  type StyleSignalEvidenceMode,
  type StyleSignalType,
} from "@/lib/adaptation-rules";
import type { StyleVariant } from "@/lib/prompts";
import {
  cleanupTranscriptRows,
  type TranscriptCleanupSourceRow,
  type ValidatedTranscriptCleanupRow,
} from "@/lib/transcript-cleanup";
import { normalizeLiveUsageSnapshot } from "@/lib/live-usage";
import {
  buildFeedbackReportTrend,
  generateConversationFeedbackReport,
  getFeedbackReportModel,
  hasConversationFeedbackReportContent,
  isCoachReportV2,
  isFeedbackReportEnabled,
  parseFeedbackReportResponse,
  type ConversationFeedbackReport,
  type ConversationPracticeTarget,
  type FeedbackReportTrend,
  type FeedbackReportSourceTurn,
} from "@/lib/post-session-feedback-report";
import type { ReportPracticeSeed } from "@/lib/report-practice-seed";
import {
  getPostSessionSttConfig,
  transcribePostSessionAudioTurns,
  type PostSessionSttAudioTurnInput,
  type PostSessionSttTurnResult,
} from "@/lib/post-session-stt";
import {
  CUSTOM_SCENE_PENDING_PRACTICE_MODE,
  createScenarioPresetPracticeContext,
  parseScenarioPracticeContext,
  SCENARIO_PRESETS,
  withResolvedScenarioScene,
  type ScenarioPracticeContext,
} from "@/lib/practice-plan";
import { resolveConversationSceneFromTranscript } from "@/lib/conversation-scene-resolver";
import {
  buildSavableExpressionCandidate,
  SAVED_EXPRESSIONS_LIMIT,
  type SavedExpressionListItem,
} from "@/lib/saved-expressions";
import { parseScenarioIntentWithGemini } from "@/lib/scenario-intent-parser";
import { normalizeUserTurnVadMetadata } from "@/lib/user-turn-vad";

export type OwnerKind = "guest" | "user";
export type MemoryOwner = {
  kind: OwnerKind;
  id: string;
  guestId?: string;
  shouldSetGuestCookie: boolean;
};

export type TranscriptChunkInput = {
  clientMessageId: string;
  sequence: number;
  speaker: "user" | "agent";
  text: string;
};

export type VerifiedUserFact = {
  key: string;
  label: string;
  value: string;
  confidence: number;
  updatedAt: number;
};

export type MemorySettings = {
  memoryEnabled: boolean;
};

export type MemoryPracticeCorrectionMode = "gentle" | "normal" | "direct";
export type MemoryPracticeReplyLength = "short" | "normal";
export type MemoryPracticeStyle = {
  correctionMode: MemoryPracticeCorrectionMode;
  replyLength: MemoryPracticeReplyLength;
};

export type MemoryFactListItem = {
  key: string;
  label: string;
  value: string;
  updatedAt: number;
};

export type SoftMemoryListItem = {
  id: string;
  memoryType: SoftMemoryType;
  summary: string;
  valueText: string | null;
  sourceCount: number;
  lastSeenAt: number;
  expiresAt: number | null;
};

type TranscriptRow = TranscriptCleanupSourceRow;

type ConversationOwnerRow = {
  owner_kind: OwnerKind;
  owner_id: string;
};

type ConversationStatus = "active" | "ended";

type ConversationForOwnerRow = ConversationOwnerRow & {
  status: ConversationStatus;
};

type SummaryRow = {
  summary_text: string | null;
};

type UserMemoryRow = {
  id: string;
  conversation_id?: string;
  memory_type: SoftMemoryType;
  slot_key: string;
  summary: string;
  value_text: string | null;
  evidence_quote: string;
  confidence: number;
  sensitivity: "none" | "low" | "high";
  source_count: number;
  first_seen_at: number;
  last_seen_at: number;
  expires_at: number | null;
  status: string;
  created_at: number;
  updated_at: number;
};

type ErrorPatternRow = {
  id: string;
  pattern_key: string;
  category: ErrorPatternCategory;
  description: string;
  bad_example: string | null;
  good_example: string | null;
  explanation: string | null;
  evidence_quote: string;
  occurrence_count: number;
  severity: number;
  confidence: number;
  source_count: number;
  first_seen_at: number;
  last_seen_at: number;
  status: AdaptationStatus;
  created_at: number;
  updated_at: number;
};

type StyleAdaptationSignalRow = {
  id: string;
  signal_key: string;
  signal_type: StyleSignalType;
  summary: string;
  value_text: string | null;
  value_num: number | null;
  evidence_quote: string;
  evidence_mode: StyleSignalEvidenceMode;
  confidence: number;
  source_count: number;
  first_seen_at: number;
  last_seen_at: number;
  status: AdaptationStatus;
  created_at: number;
  updated_at: number;
};

type MemoryTombstoneRow = {
  memory_type: SoftMemoryType;
  slot_key: string;
};

type MemoryPreferenceRow = {
  memory_enabled: number;
  correction_mode?: string | null;
  reply_length?: string | null;
};

type UserFactRow = {
  fact_key: string;
  fact_label: string;
  fact_value: string;
  fact_value_norm?: string;
  confidence: number;
  source_conversation_id?: string;
  source_text?: string;
  created_at?: number;
  updated_at: number;
};

type FactTombstoneRow = {
  fact_key: string;
  fact_value_norm: string;
  created_at: number;
};

type PostProcessJobStatus = "pending" | "running" | "ready" | "failed";
type CleanupJobStatus = "pending" | "running" | "ready" | "failed" | "skipped";
type SummaryJobStatus = "pending" | "running" | "ready" | "failed" | "skipped";
type MemoryJobStatus = "pending" | "running" | "stored" | "failed" | "skipped";
type AdaptationJobStatus =
  | "pending"
  | "running"
  | "stored"
  | "failed"
  | "skipped";
type SttJobStatus = "pending" | "running" | "ready" | "failed" | "skipped";
type FeedbackReportJobStatus =
  | "pending"
  | "running"
  | "ready"
  | "failed"
  | "skipped";
type MemoryAuditActorType = "system" | "user" | "admin" | "job";

type ConversationPostProcessJobRow = {
  conversation_id: string;
  owner_kind: OwnerKind;
  owner_id: string;
  status: PostProcessJobStatus;
  cleanup_status: CleanupJobStatus;
  summary_status: SummaryJobStatus;
  memory_status: MemoryJobStatus;
  adaptation_status: AdaptationJobStatus;
  stt_status: SttJobStatus;
  feedback_report_status: FeedbackReportJobStatus;
  attempts: number;
  lease_expires_at: number | null;
  last_error_text: string | null;
  created_at: number;
  updated_at: number;
};

type ConversationPostProcessStatus = {
  conversationId: string;
  status: PostProcessJobStatus;
  cleanupStatus: CleanupJobStatus;
  summaryStatus: SummaryJobStatus;
  memoryStatus: MemoryJobStatus;
  adaptationStatus: AdaptationJobStatus;
  sttStatus: SttJobStatus;
  feedbackReportStatus: FeedbackReportJobStatus;
  attempts: number;
  leaseExpiresAt: number | null;
  lastErrorText: string | null;
  updatedAt: number;
};

type PostSessionSttTurnRow = {
  source_client_message_id: string;
  sequence: number;
  live_text: string;
  vad_metadata_json: string | null;
  stt_text: string | null;
  normalized_stt_text: string | null;
  status: "ready" | "failed" | "skipped";
  error_text: string | null;
};

type FeedbackReportRow = {
  status: "ready" | "failed" | "skipped";
  report_json: string | null;
  error_text: string | null;
  updated_at: number;
};

type FeedbackReportHistoryRow = FeedbackReportRow & {
  conversation_id: string;
};

type LearningReportListRow = {
  conversation_id: string;
  conversation_updated_at: number;
  feedback_status: FeedbackReportJobStatus | null;
  job_status: FeedbackReportJobStatus | null;
  report_json: string | null;
  error_text: string | null;
  report_updated_at: number | null;
  job_updated_at: number | null;
  scenario_id: string | null;
  practice_mode: string | null;
  resolved_scene_label_zh: string | null;
};

type SavedExpressionRow = {
  id: string;
  phrase: string;
  usage_zh: string;
  source_conversation_id: string;
  source_expression_index: number;
  source_practice_mode: string | null;
  source_scenario_id: string | null;
  source_scenario_label: string;
  created_at: number;
  updated_at: number;
};

type SavedExpressionSourceRow = {
  report_json: string | null;
  practice_mode: string | null;
  scenario_id: string | null;
  resolved_scene_label_zh: string | null;
};

type ConversationPracticeTargetRow = {
  target_source: string;
  target_expression: string;
  usage_zh: string;
  source_saved_expression_id: string | null;
  source_scenario_label: string | null;
};

type ConversationPracticeContextRow = {
  practice_mode: string;
  scenario_id: string | null;
  profile_chips_json: string;
  selected_profile_chip: string | null;
  selection_source: string | null;
  current_step: string;
  resolved_scene_source: string | null;
  resolved_scene_label_zh: string | null;
  resolved_scene_summary_zh: string | null;
  resolved_partner_role: string | null;
  resolved_user_goal_zh: string | null;
};

export type ConversationFeedbackReportStatus = {
  conversationId: string;
  status: FeedbackReportJobStatus;
  report: ConversationFeedbackReport | null;
  errorText: string | null;
  updatedAt: number | null;
};

export type ConversationLearningReportStatus = ConversationFeedbackReportStatus & {
  trend: FeedbackReportTrend;
};

export type ConversationLearningReportListItem = {
  conversationId: string;
  status: FeedbackReportJobStatus;
  updatedAt: number;
  overallStars: number | null;
  summary: string;
  scenarioLabel: string;
  errorText: string | null;
};

const GUEST_COOKIE_NAME = "aesca_guest_id";
const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const LANGUAGE_PAIR = "zh-CN>en";
const DEFAULT_SUMMARY_MODEL = "gemini-2.5-flash";
const DEFAULT_MEMORY_MODEL = DEFAULT_SUMMARY_MODEL;
const DEFAULT_ADAPTATION_MODEL = DEFAULT_SUMMARY_MODEL;
const DEFAULT_TRANSCRIPT_CLEANUP_MODEL = DEFAULT_SUMMARY_MODEL;
const SUMMARY_MAX_CHARS = 900;
const MAX_PREVIOUS_SUMMARY_CANDIDATES = 5;
const MAX_PREVIOUS_FACTS = 24;
const MAX_PREVIOUS_SOFT_MEMORIES = 5;
const MAX_PREVIOUS_SOFT_MEMORY_CANDIDATES = 20;
const MAX_PREVIOUS_RECAST_ERROR_PATTERNS = 1;
const MAX_RECAST_ERROR_PATTERN_CANDIDATES = 10;
const MAX_PREVIOUS_STYLE_ADAPTATION_SIGNALS = 1;
const MAX_STYLE_ADAPTATION_SIGNAL_CANDIDATES = 10;
const SCENARIO_INTENT_TRANSCRIPT_MAX_CHARS = 1400;
const DEFAULT_MEMORY_PRACTICE_STYLE: MemoryPracticeStyle = {
  correctionMode: "normal",
  replyLength: "normal",
};
const SOFT_MEMORY_MAX_INPUT_CHARS = 24000;
const SOFT_MEMORY_MAX_OUTPUT_TOKENS = 900;
const ADAPTATION_MAX_INPUT_CHARS = 24000;
const ADAPTATION_MAX_OUTPUT_TOKENS = 1200;
const DAY_MS = 24 * 60 * 60 * 1000;
const POST_PROCESS_LEASE_MS = 2 * 60 * 1000;
const STT_AUDIO_SAMPLE_RATE = 16000;
const STT_AUDIO_CHANNEL_COUNT = 1;
const STT_AUDIO_ENCODING = "LINEAR16";
const STT_AUDIO_MAX_TURN_MS = 55_000;
const STT_AUDIO_MAX_TOTAL_MS = 180_000;
const STT_AUDIO_MAX_TURN_BASE64_CHARS = 2_600_000;
const SENSITIVE_FACT_CUE =
  /\b(favorite|prefer|prefers|preferred|like|likes|liked|love|loves|loved|enjoy|enjoys|enjoyed|name|called|goal|goals|want|wants|wanted|brother|sister|family|sport|sports|drink|coffee|job|work|live|lives|from)\b/i;

const SUMMARY_ALLOWED_TERMS = new Set([
  "alex",
  "and",
  "about",
  "again",
  "an",
  "as",
  "asked",
  "brought",
  "but",
  "brother",
  "callback",
  "callbacks",
  "called",
  "casual",
  "chat",
  "clearly",
  "companion",
  "continue",
  "conversation",
  "discussed",
  "drink",
  "english",
  "enjoy",
  "enjoyed",
  "enjoys",
  "family",
  "favorite",
  "favourite",
  "for",
  "from",
  "goal",
  "goals",
  "had",
  "has",
  "have",
  "in",
  "job",
  "like",
  "liked",
  "likes",
  "live",
  "lived",
  "lives",
  "love",
  "loved",
  "loves",
  "name",
  "later",
  "naturally",
  "next",
  "note",
  "on",
  "own",
  "prefer",
  "preferred",
  "prefers",
  "practice",
  "practiced",
  "recap",
  "said",
  "session",
  "shared",
  "short",
  "sister",
  "sport",
  "sports",
  "the",
  "their",
  "them",
  "they",
  "this",
  "to",
  "talked",
  "topic",
  "topics",
  "user",
  "voice",
  "was",
  "were",
  "whether",
  "want",
  "wanted",
  "wants",
  "with",
]);

export class MemoryRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MemoryRequestError";
    this.status = status;
  }
}

export function isStyleVariant(value: unknown): value is StyleVariant {
  return value === "chill" || value === "witty" || value === "warm";
}

export async function getMemoryDb() {
  const { env } = await getCloudflareContext({ async: true });

  if (!env.DB) {
    throw new Error("D1 DB binding is not configured.");
  }

  return env.DB;
}

export async function resolveMemoryOwner(request: NextRequest): Promise<MemoryOwner> {
  const identity = await getCurrentIdentity(request);

  if (identity) {
    return ownerFromIdentity(identity);
  }

  const existingGuestId = getValidGuestId(request);
  const guestId = existingGuestId ?? crypto.randomUUID();

  return {
    kind: "guest",
    id: `guest:${guestId}`,
    guestId,
    shouldSetGuestCookie: !existingGuestId,
  };
}

export function getGuestOwnerFromCookie(request: NextRequest): MemoryOwner | null {
  const guestId = getValidGuestId(request);

  if (!guestId) {
    return null;
  }

  return {
    kind: "guest",
    id: `guest:${guestId}`,
    guestId,
    shouldSetGuestCookie: false,
  };
}

export async function getSignedInOwner(
  request: NextRequest,
): Promise<MemoryOwner | null> {
  const identity = await getCurrentIdentity(request);
  return identity ? ownerFromIdentity(identity) : null;
}

export function attachGuestCookie(
  response: NextResponse,
  owner: MemoryOwner,
  request?: NextRequest,
) {
  if (owner.kind !== "guest" || !owner.guestId || !owner.shouldSetGuestCookie) {
    return response;
  }

  response.cookies.set(GUEST_COOKIE_NAME, owner.guestId, {
    httpOnly: true,
    maxAge: GUEST_COOKIE_MAX_AGE,
    path: "/",
    sameSite: "lax",
    secure: request
      ? request.nextUrl.protocol === "https:"
      : process.env.NODE_ENV === "production",
  });

  return response;
}

export async function getMemorySettingsForOwner(
  owner: MemoryOwner,
): Promise<MemorySettings> {
  const db = await getMemoryDb();
  return {
    memoryEnabled: await getMemoryEnabledForOwner(db, owner),
  };
}

export async function updateMemorySettingsForOwner(
  owner: MemoryOwner,
  memoryEnabled: boolean,
): Promise<MemorySettings> {
  const db = await getMemoryDb();
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO memory_preferences (
        owner_kind, owner_id, memory_enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(owner_kind, owner_id) DO UPDATE SET
        memory_enabled = excluded.memory_enabled,
        updated_at = excluded.updated_at`,
    )
    .bind(owner.kind, owner.id, memoryEnabled ? 1 : 0, now, now)
    .run();

  return { memoryEnabled };
}

export async function getMemoryOverviewForOwner(owner: MemoryOwner) {
  const db = await getMemoryDb();
  const [memoryEnabled, facts, softMemories, practiceStyle] = await Promise.all([
    getMemoryEnabledForOwner(db, owner),
    listUserFactsForOwner(db, owner),
    listSoftMemoriesForOwner(owner),
    getMemoryPracticeStyleForOwner(db, owner),
  ]);

  return {
    memoryEnabled,
    facts,
    softMemories,
    practiceStyle,
  };
}

export async function updateMemoryPracticeStyleForOwner(
  owner: MemoryOwner,
  practiceStyle: MemoryPracticeStyle,
) {
  const db = await getMemoryDb();
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO memory_preferences (
        owner_kind, owner_id, memory_enabled, correction_mode, reply_length,
        created_at, updated_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?)
      ON CONFLICT(owner_kind, owner_id) DO UPDATE SET
        correction_mode = excluded.correction_mode,
        reply_length = excluded.reply_length,
        updated_at = excluded.updated_at`,
    )
    .bind(
      owner.kind,
      owner.id,
      practiceStyle.correctionMode,
      practiceStyle.replyLength,
      now,
      now,
    )
    .run();

  return { practiceStyle };
}

export async function deleteUserFactForOwner(
  owner: MemoryOwner,
  factKey: string,
  factValue?: string,
) {
  if (!isValidFactKey(factKey)) {
    throw new MemoryRequestError("factKey is invalid.", 400);
  }

  const factValueNorm =
    typeof factValue === "string"
      ? normalizeFactTombstoneValue(factValue)
      : "";

  if (typeof factValue === "string" && !factValueNorm) {
    throw new MemoryRequestError("fact value is invalid.", 400);
  }

  const db = await getMemoryDb();
  const factsResult =
    typeof factValue === "string"
      ? await db
          .prepare(
            `SELECT fact_key, fact_label, fact_value, fact_value_norm,
                confidence, source_conversation_id, source_text, created_at, updated_at
              FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?
                AND fact_value_norm = ?
              ORDER BY updated_at DESC`,
          )
          .bind(owner.kind, owner.id, factKey, factValueNorm)
          .all<UserFactRow>()
      : await db
          .prepare(
            `SELECT fact_key, fact_label, fact_value, fact_value_norm,
                confidence, source_conversation_id, source_text, created_at, updated_at
              FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?
              ORDER BY updated_at DESC`,
          )
          .bind(owner.kind, owner.id, factKey)
          .all<UserFactRow>();
  const facts = (factsResult.results ?? []) as UserFactRow[];

  if (!facts.length) {
    throw new MemoryRequestError("Fact not found.", 404);
  }

  const now = Date.now();
  const statements: D1PreparedStatement[] = [
    typeof factValue === "string"
      ? db
          .prepare(
            `DELETE FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?
                AND fact_value_norm = ?`,
          )
          .bind(owner.kind, owner.id, factKey, factValueNorm)
      : db
          .prepare(
            `DELETE FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?`,
          )
          .bind(owner.kind, owner.id, factKey),
  ];

  for (const fact of facts) {
    statements.push(
      buildFactTombstoneStatement({
        db,
        owner,
        factKey: fact.fact_key,
        factLabel: fact.fact_label,
        factValue: fact.fact_value,
        reason: "user_deleted",
        now,
      }),
    );
  }

  await db.batch(statements);

  return {
    deleted: true as const,
    factKey,
    factValue: typeof factValue === "string" ? facts[0].fact_value : undefined,
    deletedCount: facts.length,
  };
}

async function listUserFactsForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<MemoryFactListItem[]> {
  const facts = await db
    .prepare(
      `SELECT fact_key, fact_label, fact_value, updated_at
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
        ORDER BY updated_at DESC
        LIMIT ?`,
    )
    .bind(owner.kind, owner.id, MAX_PREVIOUS_FACTS)
    .all<{
      fact_key: string;
      fact_label: string;
      fact_value: string;
      updated_at: number;
    }>();

  return (facts.results ?? []).map((fact) => ({
    key: fact.fact_key,
    label: fact.fact_label,
    value: fact.fact_value,
    updatedAt: fact.updated_at,
  }));
}

async function getMemoryPracticeStyleForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<MemoryPracticeStyle> {
  try {
    const row = await db
      .prepare(
        `SELECT correction_mode, reply_length
          FROM memory_preferences
          WHERE owner_kind = ?
            AND owner_id = ?
          LIMIT 1`,
      )
      .bind(owner.kind, owner.id)
      .first<MemoryPreferenceRow>();

    return normalizeMemoryPracticeStyle({
      correctionMode: row?.correction_mode,
      replyLength: row?.reply_length,
    });
  } catch (error) {
    if (isMissingMemoryPreferenceTableError(error)) {
      return DEFAULT_MEMORY_PRACTICE_STYLE;
    }

    throw error;
  }
}

function normalizeMemoryPracticeStyle(value: {
  correctionMode?: unknown;
  replyLength?: unknown;
}): MemoryPracticeStyle {
  const correctionMode =
    value.correctionMode === "gentle" ||
    value.correctionMode === "normal" ||
    value.correctionMode === "direct"
      ? value.correctionMode
      : DEFAULT_MEMORY_PRACTICE_STYLE.correctionMode;
  const replyLength =
    value.replyLength === "short" || value.replyLength === "normal"
      ? value.replyLength
      : DEFAULT_MEMORY_PRACTICE_STYLE.replyLength;

  return { correctionMode, replyLength };
}

export function parseMemoryPracticeStyleInput(value: {
  correctionMode?: unknown;
  replyLength?: unknown;
}): MemoryPracticeStyle {
  if (
    value.correctionMode !== "gentle" &&
    value.correctionMode !== "normal" &&
    value.correctionMode !== "direct"
  ) {
    throw new MemoryRequestError("correctionMode is invalid.", 400);
  }

  if (value.replyLength !== "short" && value.replyLength !== "normal") {
    throw new MemoryRequestError("replyLength is invalid.", 400);
  }

  return {
    correctionMode: value.correctionMode as MemoryPracticeCorrectionMode,
    replyLength: value.replyLength as MemoryPracticeReplyLength,
  };
}

export async function listSoftMemoriesForOwner(
  owner: MemoryOwner,
): Promise<SoftMemoryListItem[]> {
  const db = await getMemoryDb();
  const now = Date.now();

  try {
    const memories = await db
      .prepare(
        `SELECT id, memory_type, summary, value_text, source_count,
            last_seen_at, expires_at
          FROM user_memories
          WHERE owner_kind = ?
            AND owner_id = ?
            AND status = 'active'
            AND (expires_at IS NULL OR expires_at > ?)
          ORDER BY last_seen_at DESC, updated_at DESC`,
      )
      .bind(owner.kind, owner.id, now)
      .all<{
        id: string;
        memory_type: SoftMemoryType;
        summary: string;
        value_text: string | null;
        source_count: number;
        last_seen_at: number;
        expires_at: number | null;
      }>();

    return (memories.results ?? []).map((memory) => ({
      id: memory.id,
      memoryType: memory.memory_type,
      summary: memory.summary,
      valueText: memory.value_text,
      sourceCount: memory.source_count,
      lastSeenAt: memory.last_seen_at,
      expiresAt: memory.expires_at,
    }));
  } catch (error) {
    if (isMissingSoftMemoryTableError(error)) {
      return [];
    }

    throw error;
  }
}

export async function deleteSoftMemoryForOwner(
  owner: MemoryOwner,
  memoryId: string,
) {
  if (!isUuid(memoryId)) {
    throw new MemoryRequestError("memoryId is invalid.", 400);
  }

  const db = await getMemoryDb();

  try {
    const memory = await db
      .prepare(
        `SELECT id, conversation_id, memory_type, slot_key, summary, value_text,
            evidence_quote, confidence, sensitivity, source_count, first_seen_at,
            last_seen_at, expires_at, status, created_at, updated_at
          FROM user_memories
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?
            AND status = 'active'
          LIMIT 1`,
      )
      .bind(memoryId, owner.kind, owner.id)
      .first<UserMemoryRow>();

    if (!memory) {
      throw new MemoryRequestError("Soft memory not found.", 404);
    }

    const now = Date.now();
    const interestKey =
      memory.memory_type === "interest"
        ? memory.slot_key.replace(/^interest_/, "")
        : "";

    await db.batch([
      db
        .prepare(
          `UPDATE user_memories
            SET status = 'deleted',
                updated_at = ?
            WHERE id = ?
              AND owner_kind = ?
              AND owner_id = ?
              AND status = 'active'`,
        )
        .bind(now, memory.id, owner.kind, owner.id),
      db
        .prepare(
          `UPDATE interest_profile
            SET status = 'deleted',
                updated_at = ?
            WHERE owner_kind = ?
              AND owner_id = ?
              AND status = 'active'
              AND (source_memory_id = ? OR interest_key = ?)`,
        )
        .bind(now, owner.kind, owner.id, memory.id, interestKey),
      db
        .prepare(
          `INSERT INTO memory_tombstones (
            id, owner_kind, owner_id, memory_type, slot_key, value_hash,
            reason, created_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, NULL, 'user_deleted', ?, NULL)
          ON CONFLICT(owner_kind, owner_id, memory_type, slot_key) DO UPDATE SET
            value_hash = excluded.value_hash,
            reason = excluded.reason,
            expires_at = excluded.expires_at`,
        )
        .bind(
          crypto.randomUUID(),
          owner.kind,
          owner.id,
          memory.memory_type,
          memory.slot_key,
          now,
        ),
    ]);

    await writeMemoryAudit({
      db,
      owner,
      conversationId: memory.conversation_id ?? null,
      memoryId: memory.id,
      action: "update",
      reason: "user_deleted",
      candidate: null,
      before: memory,
      after: { ...memory, status: "deleted", updated_at: now },
      actorType: "user",
    });

    return { deleted: true as const, memoryId: memory.id };
  } catch (error) {
    if (isMissingSoftMemoryTableError(error)) {
      throw new MemoryRequestError("Soft memory not found.", 404);
    }

    throw error;
  }
}

async function getMemoryEnabledForOwner(db: D1Database, owner: MemoryOwner) {
  try {
    const row = await db
      .prepare(
        `SELECT memory_enabled
          FROM memory_preferences
          WHERE owner_kind = ?
            AND owner_id = ?
          LIMIT 1`,
      )
      .bind(owner.kind, owner.id)
      .first<MemoryPreferenceRow>();

    return row ? row.memory_enabled === 1 : true;
  } catch (error) {
    if (isMissingMemoryPreferenceTableError(error)) {
      return true;
    }

    throw error;
  }
}

export async function createMemoryConversation(
  owner: MemoryOwner,
  style: StyleVariant,
  practiceContext?: ScenarioPracticeContext,
  practiceTargetSeed?: ReportPracticeSeed,
) {
  const db = await getMemoryDb();
  const now = Date.now();
  const conversationId = crypto.randomUUID();

  await db
    .prepare(
      `INSERT INTO conversations (
        id, owner_kind, owner_id, style, language_pair, status,
        started_at, ended_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, NULL, ?, ?)`,
    )
    .bind(
      conversationId,
      owner.kind,
      owner.id,
      style,
      LANGUAGE_PAIR,
      now,
      now,
      now,
    )
    .run();

  if (practiceContext) {
    await persistConversationPracticeContext(
      db,
      conversationId,
      practiceContext,
      now,
    );
  }

  if (practiceTargetSeed) {
    await persistConversationPracticeTargetFromSeed({
      conversationId,
      db,
      now,
      owner,
      seed: practiceTargetSeed,
    });
  }

  const memoryEnabled = await getMemoryEnabledForOwner(db, owner);

  if (!memoryEnabled) {
    return {
      conversationId,
      previousSummary: undefined,
      previousFacts: [],
      previousSoftMemories: [],
      previousRecastErrorPatterns: [],
      previousStyleAdaptationSignals: [],
      previousPracticeStyle: undefined,
      previousScenarioContext: undefined,
    };
  }

  const previousSummaries = await db
    .prepare(
      `SELECT summary_text
        FROM session_summaries
        WHERE owner_kind = ?
          AND owner_id = ?
          AND status = 'ready'
          AND summary_text IS NOT NULL
          AND length(summary_text) >= 40
        ORDER BY created_at DESC
        LIMIT ?`,
    )
    .bind(owner.kind, owner.id, MAX_PREVIOUS_SUMMARY_CANDIDATES)
    .all<SummaryRow>();
  const previousFacts = await getVerifiedFactsForOwner(db, owner);
  const previousSoftMemories = await getSoftContinuityMemoriesForOwner(db, owner);
  const previousRecastErrorPatterns = await getRecastErrorPatternsForOwner(
    db,
    owner,
  );
  const previousStyleAdaptationSignals =
    await getPromptStyleAdaptationSignalsForOwner(db, owner);
  const previousPracticeStyle = await getMemoryPracticeStyleForOwner(db, owner);
  const targetLanguageUpdatedAt = getVerifiedFactUpdatedAt(
    previousFacts,
    "target_language",
  );
  const previousScenarioContext = await getLatestConversationScenarioContextForOwner(
    db,
    owner,
    { minUpdatedAt: targetLanguageUpdatedAt },
  );

  const cleanPreviousSummary = ((previousSummaries.results ?? []) as SummaryRow[])
    .map((summary) => getInjectableSessionSummary(summary.summary_text))
    .find(Boolean);

  return {
    conversationId,
    previousSummary: cleanPreviousSummary || undefined,
    previousFacts,
    previousSoftMemories,
    previousRecastErrorPatterns,
    previousStyleAdaptationSignals,
    previousPracticeStyle,
    previousScenarioContext: previousScenarioContext ?? undefined,
  };
}

async function persistConversationPracticeTargetFromSeed({
  conversationId,
  db,
  now,
  owner,
  seed,
}: {
  conversationId: string;
  db: D1Database;
  now: number;
  owner: MemoryOwner;
  seed: ReportPracticeSeed;
}) {
  if (seed.source !== "saved_expression" || !seed.sourceExpressionId) {
    return;
  }

  try {
    const expression = await db
      .prepare(
        `SELECT id, phrase, usage_zh, source_conversation_id,
            source_expression_index, source_practice_mode, source_scenario_id,
            source_scenario_label, created_at, updated_at
          FROM saved_expressions
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?
          LIMIT 1`,
      )
      .bind(seed.sourceExpressionId, owner.kind, owner.id)
      .first<SavedExpressionRow>();

    if (!expression) {
      return;
    }

    await db
      .prepare(
        `INSERT INTO conversation_practice_targets (
          conversation_id, target_source, target_expression, usage_zh,
          source_saved_expression_id, source_scenario_label, created_at,
          updated_at
        ) VALUES (?, 'saved_expression', ?, ?, ?, ?, ?, ?)
        ON CONFLICT(conversation_id) DO UPDATE SET
          target_source = excluded.target_source,
          target_expression = excluded.target_expression,
          usage_zh = excluded.usage_zh,
          source_saved_expression_id = excluded.source_saved_expression_id,
          source_scenario_label = excluded.source_scenario_label,
          updated_at = excluded.updated_at`,
      )
      .bind(
        conversationId,
        expression.phrase,
        expression.usage_zh,
        expression.id,
        expression.source_scenario_label,
        now,
        now,
      )
      .run();
  } catch (error) {
    if (isMissingPracticeTargetTableError(error)) {
      return;
    }

    throw error;
  }
}

async function persistConversationPracticeContext(
  db: D1Database,
  conversationId: string,
  practiceContext: ScenarioPracticeContext,
  now: number,
) {
  const scenarioId =
    practiceContext.mode === "scenario_preset"
      ? practiceContext.scenarioId
      : null;
  const selectionSource =
    practiceContext.mode === "scenario_preset"
      ? practiceContext.selectionSource
      : null;

  try {
    await db
      .prepare(
        `INSERT INTO conversation_scenario_contexts (
          conversation_id, practice_mode, scenario_id, profile_chips_json,
          selected_profile_chip, selection_source, current_step,
          resolved_scene_source, resolved_scene_label_zh,
          resolved_scene_summary_zh, resolved_partner_role,
          resolved_user_goal_zh, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(conversation_id) DO UPDATE SET
          practice_mode = excluded.practice_mode,
          scenario_id = excluded.scenario_id,
          profile_chips_json = excluded.profile_chips_json,
          selected_profile_chip = excluded.selected_profile_chip,
          selection_source = excluded.selection_source,
          current_step = excluded.current_step,
          resolved_scene_source = excluded.resolved_scene_source,
          resolved_scene_label_zh = excluded.resolved_scene_label_zh,
          resolved_scene_summary_zh = excluded.resolved_scene_summary_zh,
          resolved_partner_role = excluded.resolved_partner_role,
          resolved_user_goal_zh = excluded.resolved_user_goal_zh,
          updated_at = excluded.updated_at`,
      )
      .bind(
        conversationId,
        practiceContext.mode,
        scenarioId,
        JSON.stringify(practiceContext.profileChips),
        practiceContext.selectedProfileChip ?? null,
        selectionSource,
        practiceContext.currentStep,
        practiceContext.resolvedSceneSource ?? null,
        practiceContext.resolvedSceneLabelZh ?? null,
        practiceContext.resolvedSceneSummaryZh ?? null,
        practiceContext.resolvedPartnerRole ?? null,
        practiceContext.resolvedUserGoalZh ?? null,
        now,
        now,
      )
      .run();
  } catch (error) {
    if (isMissingPracticeContextTableError(error)) {
      return;
    }

    throw error;
  }
}

export async function updateConversationScenarioContextForOwner(
  owner: MemoryOwner,
  conversationId: string,
  practiceContext: ScenarioPracticeContext,
) {
  const db = await getMemoryDb();

  await requireConversationForOwner(db, owner, conversationId);
  await persistConversationPracticeContext(
    db,
    conversationId,
    practiceContext,
    Date.now(),
  );

  return { ok: true as const };
}

export async function upsertUserNameFactFromTranscriptForOwner({
  conversationId,
  owner,
  text,
}: {
  conversationId: string;
  owner: MemoryOwner;
  text: string;
}) {
  const db = await getMemoryDb();

  await requireConversationForOwner(db, owner, conversationId);

  const candidates = extractUserFactCandidates({
    transcriptRows: [{ sequence: 0, speaker: "user", text }],
  }).filter((candidate) => candidate.factKey === "name");
  const candidate = candidates[0];

  if (!candidate) {
    await writeUserFactAuditSafely({
      db,
      owner,
      conversationId,
      action: "skip",
      reason: "no_name_candidate",
      candidate: {
        factKey: "name",
        sourceText: text.slice(0, 240),
      },
    });
    return {
      conversationId,
      reason: "no_name_candidate" as const,
      stored: false as const,
    };
  }

  const now = Date.now();
  const factValueNorm = normalizeFactTombstoneValue(candidate.factValue);

  if (!factValueNorm) {
    await writeUserFactAuditSafely({
      db,
      owner,
      conversationId,
      action: "skip",
      reason: "empty_name_candidate",
      candidate: {
        factKey: "name",
        sourceText: candidate.sourceText,
      },
    });
    return {
      conversationId,
      reason: "no_name_candidate" as const,
      stored: false as const,
    };
  }

  const existingNameFacts = await listExistingUserFactsForKey({
    db,
    owner,
    factKey: candidate.factKey,
  });
  const action = existingNameFacts.length ? "update" : "insert";

  await db.batch([
    db
      .prepare(
        `DELETE FROM user_facts
          WHERE owner_kind = ?
            AND owner_id = ?
            AND fact_key = 'name'
            AND fact_value_norm <> ?`,
      )
      .bind(owner.kind, owner.id, factValueNorm),
    buildUserFactUpsertStatement({
      db,
      owner,
      conversationId,
      candidate,
      now,
    }),
  ]);

  await writeUserFactAuditSafely({
    db,
    owner,
    conversationId,
    action,
    reason: "critical_name_fact_realtime",
    candidate: {
      action: candidate.action,
      factKey: candidate.factKey,
      factLabel: candidate.factLabel,
      factValue: candidate.factValue,
      sourceText: candidate.sourceText,
    },
  });

  return {
    conversationId,
    factKey: "name" as const,
    factValue: candidate.factValue,
    stored: true as const,
  };
}

export async function upsertTargetLanguageFactFromTranscriptForOwner({
  conversationId,
  owner,
  text,
}: {
  conversationId: string;
  owner: MemoryOwner;
  text: string;
}) {
  const db = await getMemoryDb();

  await requireConversationForOwner(db, owner, conversationId);

  const candidates = extractUserFactCandidates({
    transcriptRows: [{ sequence: 0, speaker: "user", text }],
  }).filter((candidate) => candidate.factKey === "target_language");
  const candidate = candidates[0];

  if (!candidate) {
    await writeUserFactAuditSafely({
      db,
      owner,
      conversationId,
      action: "skip",
      reason: "no_target_language_candidate",
      candidate: {
        factKey: "target_language",
        sourceText: text.slice(0, 240),
      },
    });
    return {
      conversationId,
      reason: "no_target_language_candidate" as const,
      stored: false as const,
    };
  }

  const now = Date.now();
  const factValueNorm = normalizeFactTombstoneValue(candidate.factValue);

  if (!factValueNorm) {
    await writeUserFactAuditSafely({
      db,
      owner,
      conversationId,
      action: "skip",
      reason: "empty_target_language_candidate",
      candidate: {
        factKey: "target_language",
        sourceText: candidate.sourceText,
      },
    });
    return {
      conversationId,
      reason: "no_target_language_candidate" as const,
      stored: false as const,
    };
  }

  const existingTargetLanguageFacts = await listExistingUserFactsForKey({
    db,
    owner,
    factKey: candidate.factKey,
  });
  const action = existingTargetLanguageFacts.length ? "update" : "insert";

  await db.batch([
    db
      .prepare(
        `DELETE FROM user_facts
          WHERE owner_kind = ?
            AND owner_id = ?
            AND fact_key = 'target_language'
            AND fact_value_norm <> ?`,
      )
      .bind(owner.kind, owner.id, factValueNorm),
    buildUserFactUpsertStatement({
      db,
      owner,
      conversationId,
      candidate,
      now,
    }),
  ]);

  await writeUserFactAuditSafely({
    db,
    owner,
    conversationId,
    action,
    reason: "critical_target_language_fact_realtime",
    candidate: {
      action: candidate.action,
      factKey: candidate.factKey,
      factLabel: candidate.factLabel,
      factValue: candidate.factValue,
      sourceText: candidate.sourceText,
    },
  });

  return {
    conversationId,
    factKey: "target_language" as const,
    factValue: candidate.factValue,
    stored: true as const,
  };
}

export async function persistTranscriptChunksForOwner(
  owner: MemoryOwner,
  conversationId: string,
  chunks: TranscriptChunkInput[],
) {
  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);
  await upsertTranscriptChunks(db, conversationId, chunks);
}

export async function finalizeConversationEndForOwner({
  owner,
  conversationId,
  endedReason,
  chunks,
  liveUsage,
}: {
  owner: MemoryOwner;
  conversationId: string;
  endedReason: string;
  chunks: TranscriptChunkInput[];
  liveUsage?: unknown;
}) {
  const db = await getMemoryDb();
  logEndProcessing(
    conversationId,
    "end",
    "started",
    `${chunks.length} incoming chunks reason=${endedReason}`,
  );
  await requireConversationForOwner(db, owner, conversationId);
  await upsertTranscriptChunks(db, conversationId, chunks);

  const now = Date.now();
  await db
    .prepare(
      `UPDATE conversations
        SET status = 'ended',
            ended_at = COALESCE(ended_at, ?),
            updated_at = ?
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?`,
    )
    .bind(now, now, conversationId, owner.kind, owner.id)
    .run();
  await writeConversationLiveUsage({
    db,
    owner,
    conversationId,
    liveUsage,
  });
  const job = await ensurePendingPostProcessJob(db, owner, conversationId);
  logEndProcessing(
    conversationId,
    "end",
    "saved",
    `postProcess=${job.status}`,
  );

  return {
    ok: true as const,
    conversationStatus: "ended" as const,
    postProcessStatus: job.status,
  };
}

export async function runConversationPostProcessForOwner({
  owner,
  conversationId,
  force = false,
  sttAudioTurns = [],
}: {
  owner: MemoryOwner;
  conversationId: string;
  force?: boolean;
  sttAudioTurns?: PostSessionSttAudioTurnInput[];
}): Promise<ConversationPostProcessStatus> {
  const db = await getMemoryDb();
  const conversation = await requireConversationForOwnerWithStatus(
    db,
    owner,
    conversationId,
  );

  if (conversation.status !== "ended") {
    throw new MemoryRequestError("Conversation is not ended.", 409);
  }

  await ensurePostProcessJobExists(db, owner, conversationId);
  const claimedJob = await claimPostProcessJob({
    db,
    owner,
    conversationId,
    force,
  });

  if (!claimedJob) {
    const currentJob = await getPostProcessJob(db, owner, conversationId);

    if (!currentJob) {
      throw new MemoryRequestError("Post-process job not found.", 404);
    }

    return serializePostProcessJob(currentJob);
  }

  const postProcessStartedAt = Date.now();
  logPostProcess(
    conversationId,
    "job",
    "started",
    `attempt=${claimedJob.attempts}`,
  );

  try {
    const result = await runClaimedPostProcessJob({
      db,
      owner,
      conversationId,
      startedAt: postProcessStartedAt,
      sttAudioTurns,
    });

    return serializePostProcessJob(result);
  } catch (error) {
    await failPostProcessJob({
      db,
      conversationId,
      errorText:
        error instanceof Error ? error.message : "Post-process job failed.",
    });
    logPostProcess(
      conversationId,
      "job",
      "failed",
      error instanceof Error ? error.message : "Post-process job failed.",
    );

    const failedJob = await getPostProcessJob(db, owner, conversationId);
    if (!failedJob) {
      throw error;
    }

    return serializePostProcessJob(failedJob);
  }
}

export async function getConversationFeedbackReportForOwner({
  owner,
  conversationId,
}: {
  owner: MemoryOwner;
  conversationId: string;
}): Promise<ConversationFeedbackReportStatus> {
  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);

  const reportRow = await db
    .prepare(
      `SELECT status, report_json, error_text, updated_at
        FROM conversation_feedback_reports
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<FeedbackReportRow>();
  const job = await getPostProcessJob(db, owner, conversationId);
  const jobStatus = job?.feedback_report_status ?? "pending";

  if (!reportRow) {
    return {
      conversationId,
      status: jobStatus,
      report: null,
      errorText: null,
      updatedAt: job?.updated_at ?? null,
    };
  }

  return {
    conversationId,
    status: reportRow.status,
    report:
      reportRow.status === "ready" && reportRow.report_json
        ? parseFeedbackReportResponse(reportRow.report_json)
        : null,
    errorText: reportRow.error_text,
    updatedAt: reportRow.updated_at,
  };
}

export async function getConversationLearningReportForOwner({
  owner,
  conversationId,
}: {
  owner: MemoryOwner;
  conversationId: string;
}): Promise<ConversationLearningReportStatus> {
  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);

  const reportRow = await db
    .prepare(
      `SELECT status, report_json, error_text, updated_at
        FROM conversation_feedback_reports
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<FeedbackReportRow>();
  const job = await getPostProcessJob(db, owner, conversationId);
  const jobStatus = job?.feedback_report_status ?? "pending";
  const report =
    reportRow?.status === "ready" && reportRow.report_json
      ? parseFeedbackReportResponse(reportRow.report_json)
      : null;
  const historyRows = await db
    .prepare(
      `SELECT conversation_id, status, report_json, error_text, updated_at
        FROM conversation_feedback_reports
        WHERE owner_kind = ?
          AND owner_id = ?
          AND status = 'ready'
          AND report_json IS NOT NULL
        ORDER BY updated_at DESC
        LIMIT 6`,
    )
    .bind(owner.kind, owner.id)
    .all<FeedbackReportHistoryRow>();
  const trend = buildFeedbackReportTrend(
    ((historyRows.results ?? []) as FeedbackReportHistoryRow[]).map((row) => ({
      conversationId: row.conversation_id,
      report: row.report_json ? parseFeedbackReportResponse(row.report_json) : null,
      updatedAt: row.updated_at,
    })),
  );

  return {
    conversationId,
    status: reportRow?.status ?? jobStatus,
    report,
    trend,
    errorText: reportRow?.error_text ?? null,
    updatedAt: reportRow?.updated_at ?? job?.updated_at ?? null,
  };
}

export async function listConversationLearningReportsForOwner({
  limit = 10,
  owner,
}: {
  limit?: number;
  owner: MemoryOwner;
}): Promise<ConversationLearningReportListItem[]> {
  const db = await getMemoryDb();
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 10);
  const rows = await db
    .prepare(
      `SELECT conversations.id AS conversation_id,
          conversations.updated_at AS conversation_updated_at,
          conversation_feedback_reports.status AS feedback_status,
          conversation_postprocess_jobs.feedback_report_status AS job_status,
          conversation_feedback_reports.report_json AS report_json,
          conversation_feedback_reports.error_text AS error_text,
          conversation_feedback_reports.updated_at AS report_updated_at,
          conversation_postprocess_jobs.updated_at AS job_updated_at,
          conversation_scenario_contexts.scenario_id AS scenario_id,
          conversation_scenario_contexts.practice_mode AS practice_mode,
          conversation_scenario_contexts.resolved_scene_label_zh AS resolved_scene_label_zh
        FROM conversations
        LEFT JOIN conversation_feedback_reports
          ON conversation_feedback_reports.conversation_id = conversations.id
          AND conversation_feedback_reports.owner_kind = conversations.owner_kind
          AND conversation_feedback_reports.owner_id = conversations.owner_id
        LEFT JOIN conversation_postprocess_jobs
          ON conversation_postprocess_jobs.conversation_id = conversations.id
          AND conversation_postprocess_jobs.owner_kind = conversations.owner_kind
          AND conversation_postprocess_jobs.owner_id = conversations.owner_id
        LEFT JOIN conversation_scenario_contexts
          ON conversation_scenario_contexts.conversation_id = conversations.id
        WHERE conversations.owner_kind = ?
          AND conversations.owner_id = ?
          AND conversations.status = 'ended'
          AND (
            conversation_feedback_reports.conversation_id IS NOT NULL
            OR conversation_postprocess_jobs.conversation_id IS NOT NULL
          )
        ORDER BY COALESCE(
          conversation_feedback_reports.updated_at,
          conversation_postprocess_jobs.updated_at,
          conversations.updated_at
        ) DESC
        LIMIT ?`,
    )
    .bind(owner.kind, owner.id, safeLimit)
    .all<LearningReportListRow>();

  return ((rows.results ?? []) as LearningReportListRow[]).map((row) => {
    const status = normalizeFeedbackReportListStatus(
      row.feedback_status ?? row.job_status,
    );
    const report =
      status === "ready" && row.report_json
        ? parseFeedbackReportResponse(row.report_json)
        : null;

    return {
      conversationId: row.conversation_id,
      errorText: row.error_text,
      overallStars: report?.overallStars ?? null,
      scenarioLabel: getLearningReportScenarioLabel(row),
      status,
      summary: getLearningReportListSummary(status, report),
      updatedAt:
        row.report_updated_at ??
        row.job_updated_at ??
        row.conversation_updated_at,
    };
  });
}

export async function listSavedExpressionsForOwner({
  limit = SAVED_EXPRESSIONS_LIMIT,
  owner,
}: {
  limit?: number;
  owner: MemoryOwner;
}): Promise<SavedExpressionListItem[]> {
  requireSignedInSavedExpressionOwner(owner);

  const db = await getMemoryDb();
  const safeLimit = Math.min(
    Math.max(Math.floor(limit), 1),
    SAVED_EXPRESSIONS_LIMIT,
  );
  const rows = await db
    .prepare(
      `SELECT id, phrase, usage_zh, source_conversation_id,
          source_expression_index, source_practice_mode, source_scenario_id,
          source_scenario_label, created_at, updated_at
        FROM saved_expressions
        WHERE owner_kind = ?
          AND owner_id = ?
        ORDER BY updated_at DESC
        LIMIT ?`,
    )
    .bind(owner.kind, owner.id, safeLimit)
    .all<SavedExpressionRow>();

  return ((rows.results ?? []) as SavedExpressionRow[]).map(
    serializeSavedExpressionRow,
  );
}

export async function listSavedExpressionsForReport({
  conversationId,
  owner,
}: {
  conversationId: string;
  owner: MemoryOwner;
}): Promise<SavedExpressionListItem[]> {
  requireSignedInSavedExpressionOwner(owner);

  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);

  const rows = await db
    .prepare(
      `SELECT id, phrase, usage_zh, source_conversation_id,
          source_expression_index, source_practice_mode, source_scenario_id,
          source_scenario_label, created_at, updated_at
        FROM saved_expressions
        WHERE owner_kind = ?
          AND owner_id = ?
          AND source_conversation_id = ?
        ORDER BY source_expression_index ASC, updated_at DESC`,
    )
    .bind(owner.kind, owner.id, conversationId)
    .all<SavedExpressionRow>();

  return ((rows.results ?? []) as SavedExpressionRow[]).map(
    serializeSavedExpressionRow,
  );
}

export async function saveReportExpressionForOwner({
  conversationId,
  expressionIndex,
  owner,
}: {
  conversationId: string;
  expressionIndex: number;
  owner: MemoryOwner;
}): Promise<SavedExpressionListItem> {
  requireSignedInSavedExpressionOwner(owner);

  if (!Number.isInteger(expressionIndex) || expressionIndex < 0) {
    throw new MemoryRequestError("expressionIndex is invalid.", 400);
  }

  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);

  const source = await db
    .prepare(
      `SELECT conversation_feedback_reports.report_json AS report_json,
          conversation_scenario_contexts.practice_mode AS practice_mode,
          conversation_scenario_contexts.scenario_id AS scenario_id,
          conversation_scenario_contexts.resolved_scene_label_zh AS resolved_scene_label_zh
        FROM conversations
        LEFT JOIN conversation_feedback_reports
          ON conversation_feedback_reports.conversation_id = conversations.id
          AND conversation_feedback_reports.owner_kind = conversations.owner_kind
          AND conversation_feedback_reports.owner_id = conversations.owner_id
        LEFT JOIN conversation_scenario_contexts
          ON conversation_scenario_contexts.conversation_id = conversations.id
        WHERE conversations.id = ?
          AND conversations.owner_kind = ?
          AND conversations.owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<SavedExpressionSourceRow>();

  const report = source?.report_json
    ? parseFeedbackReportResponse(source.report_json)
    : null;

  if (!isCoachReportV2(report)) {
    throw new MemoryRequestError("Expression is not available.", 404);
  }

  const reportExpression = report.takeawayExpressions?.[expressionIndex];
  const candidate = buildSavableExpressionCandidate(reportExpression ?? {});

  if (!candidate) {
    throw new MemoryRequestError("这句先不保存。", 400);
  }

  const existing = await db
    .prepare(
      `SELECT id, phrase, usage_zh, source_conversation_id,
          source_expression_index, source_practice_mode, source_scenario_id,
          source_scenario_label, created_at, updated_at
        FROM saved_expressions
        WHERE owner_kind = ?
          AND owner_id = ?
          AND phrase_norm = ?
        LIMIT 1`,
    )
    .bind(owner.kind, owner.id, candidate.phraseNorm)
    .first<SavedExpressionRow>();

  if (!existing) {
    const countRow = await db
      .prepare(
        `SELECT COUNT(*) AS expression_count
          FROM saved_expressions
          WHERE owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(owner.kind, owner.id)
      .first<{ expression_count: number }>();

    if ((countRow?.expression_count ?? 0) >= SAVED_EXPRESSIONS_LIMIT) {
      throw new MemoryRequestError(
        "保存到 20 句了，先删掉一条再保存。",
        409,
      );
    }
  }

  const now = Date.now();
  const expressionId = existing?.id ?? crypto.randomUUID();
  const createdAt = existing?.created_at ?? now;
  const sourceScenarioLabel = getLearningReportScenarioLabel({
    practice_mode: source?.practice_mode ?? null,
    scenario_id: source?.scenario_id ?? null,
    resolved_scene_label_zh: source?.resolved_scene_label_zh ?? null,
  });

  await db
    .prepare(
      `INSERT INTO saved_expressions (
        id, owner_kind, owner_id, phrase, phrase_norm, usage_zh,
        source_conversation_id, source_expression_index, source_practice_mode,
        source_scenario_id, source_scenario_label, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_kind, owner_id, phrase_norm) DO UPDATE SET
        phrase = excluded.phrase,
        usage_zh = excluded.usage_zh,
        source_conversation_id = excluded.source_conversation_id,
        source_expression_index = excluded.source_expression_index,
        source_practice_mode = excluded.source_practice_mode,
        source_scenario_id = excluded.source_scenario_id,
        source_scenario_label = excluded.source_scenario_label,
        updated_at = excluded.updated_at`,
    )
    .bind(
      expressionId,
      owner.kind,
      owner.id,
      candidate.phrase,
      candidate.phraseNorm,
      candidate.usageZh,
      conversationId,
      expressionIndex,
      source?.practice_mode ?? null,
      source?.scenario_id ?? null,
      sourceScenarioLabel,
      createdAt,
      now,
    )
    .run();

  const saved = await db
    .prepare(
      `SELECT id, phrase, usage_zh, source_conversation_id,
          source_expression_index, source_practice_mode, source_scenario_id,
          source_scenario_label, created_at, updated_at
        FROM saved_expressions
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(expressionId, owner.kind, owner.id)
    .first<SavedExpressionRow>();

  if (!saved) {
    throw new MemoryRequestError("Expression was not saved.", 500);
  }

  return serializeSavedExpressionRow(saved);
}

export async function deleteSavedExpressionForOwner({
  expressionId,
  owner,
}: {
  expressionId: string;
  owner: MemoryOwner;
}) {
  requireSignedInSavedExpressionOwner(owner);

  if (!isUuid(expressionId)) {
    throw new MemoryRequestError("expressionId is invalid.", 400);
  }

  const db = await getMemoryDb();
  const existing = await db
    .prepare(
      `SELECT id
        FROM saved_expressions
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?`,
    )
    .bind(expressionId, owner.kind, owner.id)
    .first<{ id: string }>();

  if (!existing) {
    throw new MemoryRequestError("Expression not found.", 404);
  }

  await db
    .prepare(
      `DELETE FROM saved_expressions
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?`,
    )
    .bind(expressionId, owner.kind, owner.id)
    .run();

  return { deleted: true as const, expressionId };
}

function requireSignedInSavedExpressionOwner(owner: MemoryOwner) {
  if (owner.kind !== "user") {
    throw new MemoryRequestError("登录后才能保存表达。", 401);
  }
}

function serializeSavedExpressionRow(
  row: SavedExpressionRow,
): SavedExpressionListItem {
  return {
    id: row.id,
    phrase: row.phrase,
    usageZh: row.usage_zh,
    sourceConversationId: row.source_conversation_id,
    sourceExpressionIndex: row.source_expression_index,
    sourcePracticeMode: row.source_practice_mode,
    sourceScenarioId: row.source_scenario_id,
    sourceScenarioLabel: row.source_scenario_label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeFeedbackReportListStatus(
  status: FeedbackReportJobStatus | null,
): FeedbackReportJobStatus {
  return status ?? "pending";
}

function getLearningReportScenarioLabel(row: {
  practice_mode: string | null;
  resolved_scene_label_zh?: string | null;
  scenario_id: string | null;
}) {
  if (row.resolved_scene_label_zh?.trim()) {
    return row.resolved_scene_label_zh.trim();
  }

  if (row.practice_mode === CUSTOM_SCENE_PENDING_PRACTICE_MODE) {
    return "自定义场景";
  }

  const preset = SCENARIO_PRESETS.find(
    (scenario) => scenario.id === row.scenario_id,
  );

  return preset?.labelZh ?? "练习对话";
}

function getLearningReportListSummary(
  status: FeedbackReportJobStatus,
  report: ConversationFeedbackReport | null,
) {
  if (status === "pending" || status === "running") {
    return "这次报告还在整理，稍后再来就能看到。";
  }

  if (status === "skipped") {
    return "这次可用内容太少，先不硬生成学习报告。";
  }

  if (status === "failed") {
    return "这次学习报告没有生成成功。";
  }

  return (
    (isCoachReportV2(report)
      ? report.sessionWin?.detailZh ??
        report.sessionWin?.title ??
        report.primaryFocus?.title
      : null) ??
    report?.coachSummary ??
    report?.whatWorked ??
    "这次练习已经整理好了，可以回看具体反馈。"
  );
}

export async function transcribeAndPersistPostSessionSttTurnsForOwner({
  owner,
  conversationId,
  sttAudioTurns,
}: {
  owner: MemoryOwner;
  conversationId: string;
  sttAudioTurns: PostSessionSttAudioTurnInput[];
}): Promise<{
  status: SttJobStatus;
  processedTurnCount: number;
  readyTurnCount: number;
}> {
  const config = getPostSessionSttConfig();

  if (!config.enabled || !sttAudioTurns.length) {
    return {
      status: "skipped",
      processedTurnCount: 0,
      readyTurnCount: 0,
    };
  }

  const db = await getMemoryDb();
  await requireConversationForOwner(db, owner, conversationId);

  const transcriptRows = await db
    .prepare(
      `SELECT transcript_chunks.id,
          transcript_chunks.client_message_id AS clientMessageId,
          transcript_chunks.sequence,
          transcript_chunks.speaker,
          transcript_chunks.text
        FROM transcript_chunks
        INNER JOIN conversations
          ON conversations.id = transcript_chunks.conversation_id
        WHERE transcript_chunks.conversation_id = ?
          AND conversations.owner_kind = ?
          AND conversations.owner_id = ?
        ORDER BY transcript_chunks.sequence ASC, transcript_chunks.created_at ASC`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .all<TranscriptRow>();
  const transcript = ((transcriptRows.results ?? []) as TranscriptRow[]).filter(
    (row) => row.text.trim(),
  );
  const sttResults = await transcribePostSessionAudioTurns(sttAudioTurns, config);

  await persistPostSessionSttTurns({
    db,
    owner,
    conversationId,
    transcriptRows: transcript,
    sttResults,
  });

  const turns = await listPostSessionSttTurns(db, owner, conversationId);
  const status = getSttJobStatus(turns, sttAudioTurns.length);
  const readyTurnCount = turns.filter((turn) => turn.status === "ready").length;

  await recoverFeedbackReportAfterLateStt({
    db,
    owner,
    conversationId,
    sttStatus: status,
    sttTurns: turns,
  });

  return {
    status,
    processedTurnCount: sttResults.length,
    readyTurnCount,
  };
}

async function recoverFeedbackReportAfterLateStt({
  db,
  owner,
  conversationId,
  sttStatus,
  sttTurns,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  sttStatus: SttJobStatus;
  sttTurns: PostSessionSttTurnRow[];
}) {
  if (
    !isFeedbackReportEnabled() ||
    sttStatus !== "ready" ||
    !buildFeedbackReportSourceTurns(sttTurns).length
  ) {
    return;
  }

  const conversation = await requireConversationForOwnerWithStatus(
    db,
    owner,
    conversationId,
  );

  if (conversation.status !== "ended") {
    return;
  }

  const existingReport = await db
    .prepare(
      `SELECT status, report_json, error_text, updated_at
        FROM conversation_feedback_reports
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<FeedbackReportRow>();

  if (existingReport?.status === "ready") {
    return;
  }

  if (
    existingReport?.status === "failed" &&
    !isNoUsableSttFeedbackError(existingReport.error_text)
  ) {
    return;
  }

  const job = await getPostProcessJob(db, owner, conversationId);
  if (job?.feedback_report_status === "running") {
    return;
  }

  try {
    logPostProcess(conversationId, "feedbackReport", "late-recovery");
    await runFeedbackReportStep({
      db,
      owner,
      conversationId,
      sttStatus,
      sttTurns,
    });
  } catch (error) {
    console.error(
      "Late feedback report recovery failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}

function isNoUsableSttFeedbackError(value: string | null) {
  return Boolean(value && /No usable STT transcript/i.test(value));
}

async function runClaimedPostProcessJob({
  db,
  owner,
  conversationId,
  startedAt,
  sttAudioTurns,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  startedAt: number;
  sttAudioTurns: PostSessionSttAudioTurnInput[];
}) {
  const transcriptRows = await db
    .prepare(
      `SELECT transcript_chunks.id,
          transcript_chunks.client_message_id AS clientMessageId,
          transcript_chunks.sequence,
          transcript_chunks.speaker,
          transcript_chunks.text
        FROM transcript_chunks
        INNER JOIN conversations
          ON conversations.id = transcript_chunks.conversation_id
        WHERE transcript_chunks.conversation_id = ?
          AND conversations.owner_kind = ?
          AND conversations.owner_id = ?
        ORDER BY transcript_chunks.sequence ASC, transcript_chunks.created_at ASC`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .all<TranscriptRow>();

  const transcript = ((transcriptRows.results ?? []) as TranscriptRow[]).filter(
    (row) => row.text.trim(),
  );
  logPostProcess(conversationId, "transcript", "ready", `${transcript.length} chunks`);
  const model = process.env.GEMINI_SUMMARY_MODEL ?? DEFAULT_SUMMARY_MODEL;
  const cleanupModel =
    process.env.GEMINI_TRANSCRIPT_CLEANUP_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_TRANSCRIPT_CLEANUP_MODEL;

  const sttResult = await runPostSessionSttStep({
    db,
    owner,
    conversationId,
    transcriptRows: transcript,
    audioTurns: sttAudioTurns,
  });
  const sttPreferredRawTranscript = preferSttTranscriptRowsForFacts(
    transcript,
    sttResult.turns,
  );
  await persistScenarioContextFromTranscript({
    db,
    owner,
    conversationId,
    transcriptRows: sttPreferredRawTranscript,
  });
  const feedbackReportStatus = await runFeedbackReportStep({
    db,
    owner,
    conversationId,
    sttStatus: sttResult.status,
    sttTurns: sttResult.turns,
  });

  if (!transcript.length) {
    await writeSummary({
      db,
      conversationId,
      owner,
      model,
      status: "skipped",
      summaryText: null,
      errorText: "No finalized transcript chunks.",
    });
    await finishPostProcessJob({
      db,
      conversationId,
      status: "ready",
      cleanupStatus: "skipped",
      summaryStatus: "skipped",
      memoryStatus: "skipped",
      adaptationStatus: "skipped",
      sttStatus: sttResult.status,
      feedbackReportStatus,
      errorText: null,
    });
    logPostProcess(conversationId, "summary", "skipped", "no transcript chunks");
    logPostProcess(
      conversationId,
      "job",
      "done",
      `cleanup=skipped summary=skipped memory=skipped adaptation=skipped stt=${sttResult.status} report=${feedbackReportStatus} total=${formatDurationMs(startedAt)}`,
    );

    const job = await getPostProcessJob(db, owner, conversationId);
    if (!job) {
      throw new Error("Post-process job disappeared after empty transcript.");
    }
    return job;
  }

  const memoryEnabled = await getMemoryEnabledForOwner(db, owner);

  if (!memoryEnabled) {
    await finishPostProcessJob({
      db,
      conversationId,
      status: "ready",
      cleanupStatus: "skipped",
      summaryStatus: "skipped",
      memoryStatus: "skipped",
      adaptationStatus: "skipped",
      sttStatus: sttResult.status,
      feedbackReportStatus,
      errorText: null,
    });
    logPostProcess(
      conversationId,
      "job",
      "done",
      `memory=disabled cleanup=skipped summary=skipped memory=skipped adaptation=skipped stt=${sttResult.status} report=${feedbackReportStatus} total=${formatDurationMs(startedAt)}`,
    );

    const job = await getPostProcessJob(db, owner, conversationId);
    if (!job) {
      throw new Error("Post-process job disappeared after memory-disabled skip.");
    }
    return job;
  }

  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "cleanup",
    status: "running",
  });
  const continuityResult = await getContinuityTranscriptRows({
    db,
    conversationId,
    transcriptRows: transcript,
    model: cleanupModel,
  });
  const continuityTranscript = continuityResult.transcriptRows;
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "cleanup",
    status: continuityResult.cleanupStatus,
  });

  const sttPreferredContinuityTranscript = preferSttTranscriptRowsForFacts(
    continuityTranscript,
    sttResult.turns,
  );

  let hardFactMemoryStatus: MemoryJobStatus = "skipped";
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "memory",
    status: "running",
  });
  try {
    hardFactMemoryStatus = await persistUserFactsFromTranscript({
      db,
      owner,
      conversationId,
      transcriptRows: sttPreferredContinuityTranscript,
      rawTranscriptRows: sttPreferredRawTranscript,
    });
    logPostProcess(conversationId, "hard_facts", hardFactMemoryStatus);
  } catch (error) {
    console.error(
      "Hard fact extraction failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    hardFactMemoryStatus = "failed";
    logPostProcess(
      conversationId,
      "hard_facts",
      "failed",
      error instanceof Error ? error.message : "Hard fact extraction failed.",
    );
  }

  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "summary",
    status: "running",
  });
  const summaryResult = await writeSessionSummaryFromTranscript({
    db,
    owner,
    conversationId,
    transcriptRows: continuityTranscript,
    model,
  });
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "summary",
    status: summaryResult.summaryStatus,
  });

  let softMemoryStatus: MemoryJobStatus = "skipped";
  try {
    const memoryStartedAt = Date.now();
    logPostProcess(conversationId, "memory", "started");
    softMemoryStatus = await persistSoftMemoriesFromTranscript({
      db,
      owner,
      conversationId,
      transcriptRows: continuityTranscript,
      sessionSummary: summaryResult.summaryText,
    });
    logPostProcess(
      conversationId,
      "memory",
      softMemoryStatus,
      `duration=${formatDurationMs(memoryStartedAt)}`,
    );
  } catch (error) {
    console.error(
      "Soft memory extraction failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    softMemoryStatus = "failed";
    logPostProcess(
      conversationId,
      "memory",
      "failed",
      error instanceof Error ? error.message : "Soft memory extraction failed.",
    );
  }
  const memoryStatus = combineMemoryJobStatuses(
    hardFactMemoryStatus,
    softMemoryStatus,
  );
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "memory",
    status: memoryStatus,
  });

  let adaptationStatus: AdaptationJobStatus = "skipped";
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "adaptation",
    status: "running",
  });
  try {
    const adaptationStartedAt = Date.now();
    logPostProcess(conversationId, "adaptation", "started");
    adaptationStatus = await persistAdaptationsFromTranscript({
      db,
      owner,
      conversationId,
      transcriptRows: continuityTranscript,
    });
    logPostProcess(
      conversationId,
      "adaptation",
      adaptationStatus,
      `duration=${formatDurationMs(adaptationStartedAt)}`,
    );
  } catch (error) {
    console.error(
      "Adaptation extraction failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    adaptationStatus = "failed";
    logPostProcess(
      conversationId,
      "adaptation",
      "failed",
      error instanceof Error ? error.message : "Adaptation extraction failed.",
    );
  }
  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "adaptation",
    status: adaptationStatus,
  });

  const finalStatus =
    continuityResult.cleanupStatus === "failed" ||
    summaryResult.summaryStatus === "failed" ||
    memoryStatus === "failed" ||
    adaptationStatus === "failed"
      ? "failed"
      : "ready";
  const errorText =
    finalStatus === "failed"
      ? buildPostProcessFailureText({
          cleanupStatus: continuityResult.cleanupStatus,
          summaryStatus: summaryResult.summaryStatus,
          memoryStatus,
          adaptationStatus,
        })
      : null;

  await finishPostProcessJob({
    db,
    conversationId,
    status: finalStatus,
    cleanupStatus: continuityResult.cleanupStatus,
    summaryStatus: summaryResult.summaryStatus,
    memoryStatus,
    adaptationStatus,
    sttStatus: sttResult.status,
    feedbackReportStatus,
    errorText,
  });

  logPostProcess(
    conversationId,
    "job",
    finalStatus,
    `cleanup=${continuityResult.cleanupStatus} summary=${summaryResult.summaryStatus} memory=${memoryStatus} adaptation=${adaptationStatus} stt=${sttResult.status} report=${feedbackReportStatus} total=${formatDurationMs(startedAt)}`,
  );

  const job = await getPostProcessJob(db, owner, conversationId);
  if (!job) {
    throw new Error("Post-process job disappeared after completion.");
  }
  return job;
}

async function runPostSessionSttStep({
  db,
  owner,
  conversationId,
  transcriptRows,
  audioTurns,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  audioTurns: PostSessionSttAudioTurnInput[];
}): Promise<{ status: SttJobStatus; turns: PostSessionSttTurnRow[] }> {
  const config = getPostSessionSttConfig();

  if (!config.enabled) {
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "stt",
      status: "skipped",
    });
    return { status: "skipped", turns: [] };
  }

  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "stt",
    status: "running",
  });

  try {
    if (audioTurns.length) {
      const sttResults = await transcribePostSessionAudioTurns(audioTurns, config);
      await persistPostSessionSttTurns({
        db,
        owner,
        conversationId,
        transcriptRows,
        sttResults,
      });
    }

    const turns = await listPostSessionSttTurns(db, owner, conversationId);
    const status = getSttJobStatus(turns, audioTurns.length);

    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "stt",
      status,
    });

    return { status, turns };
  } catch (error) {
    console.error(
      "Post-session STT failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "stt",
      status: "failed",
    });
    return { status: "failed", turns: [] };
  }
}

async function runFeedbackReportStep({
  db,
  owner,
  conversationId,
  sttStatus,
  sttTurns,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  sttStatus: SttJobStatus;
  sttTurns: PostSessionSttTurnRow[];
}): Promise<FeedbackReportJobStatus> {
  if (!isFeedbackReportEnabled()) {
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "feedbackReport",
      status: "skipped",
    });
    return "skipped";
  }

  await updatePostProcessStepStatus({
    db,
    conversationId,
    step: "feedbackReport",
    status: "running",
  });

  const transcriptRows = await listFeedbackReportTranscriptRows(
    db,
    owner,
    conversationId,
  );
  const sourceTurns = buildFeedbackReportSourceTurns(sttTurns, transcriptRows);
  const model = getFeedbackReportModel();

  if (!sourceTurns.length) {
    const status: FeedbackReportJobStatus =
      sttStatus === "failed" || sttTurns.some((turn) => turn.status === "failed")
        ? "failed"
        : "skipped";
    await writeFeedbackReport({
      db,
      owner,
      conversationId,
      model,
      status,
      report: null,
      errorText:
        status === "failed"
          ? "No usable STT transcript was available for the feedback report."
          : "No usable STT transcript was available.",
    });
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "feedbackReport",
      status,
    });
    return status;
  }

  try {
    const practiceContext = await getConversationPracticeContext(
      db,
      conversationId,
    );
    const practiceTarget = await getConversationPracticeTarget(
      db,
      conversationId,
    );
    const reportPracticeContext = await resolveAndPersistConversationSceneContext({
      db,
      conversationId,
      practiceContext,
      sourceTurns,
    });
    const report = await generateConversationFeedbackReport({
      model,
      practiceContext: reportPracticeContext,
      practiceTarget,
      turns: sourceTurns,
    });
    const status: FeedbackReportJobStatus = hasConversationFeedbackReportContent(report)
      ? "ready"
      : "skipped";
    await writeFeedbackReport({
      db,
      owner,
      conversationId,
      model,
      status,
      report,
      errorText: status === "skipped" ? "No clear feedback suggestions." : null,
    });
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "feedbackReport",
      status,
    });
    return status;
  } catch (error) {
    console.error(
      "Feedback report generation failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    await writeFeedbackReport({
      db,
      owner,
      conversationId,
      model,
      status: "failed",
      report: null,
      errorText:
        error instanceof Error
          ? error.message.slice(0, 500)
          : "Feedback report generation failed.",
    });
    await updatePostProcessStepStatus({
      db,
      conversationId,
      step: "feedbackReport",
      status: "failed",
    });
    return "failed";
  }
}

async function resolveAndPersistConversationSceneContext({
  db,
  conversationId,
  practiceContext,
  sourceTurns,
}: {
  db: D1Database;
  conversationId: string;
  practiceContext: ScenarioPracticeContext | null;
  sourceTurns: FeedbackReportSourceTurn[];
}): Promise<ScenarioPracticeContext | null> {
  if (!practiceContext) {
    logPostProcess(conversationId, "scene_resolver", "skipped", "no context");
    return null;
  }

  if (!sourceTurns.length) {
    logPostProcess(conversationId, "scene_resolver", "skipped", "no turns");
    return practiceContext;
  }

  const result = await resolveConversationSceneFromTranscript({
    practiceContext,
    turns: sourceTurns,
  });

  if (result.status !== "resolved") {
    logPostProcess(conversationId, "scene_resolver", "skipped", result.reason);
    return practiceContext;
  }

  const nextContext = withResolvedScenarioScene(
    practiceContext,
    result.resolvedScene,
  );

  await persistConversationPracticeContext(
    db,
    conversationId,
    nextContext,
    Date.now(),
  );
  logPostProcess(
    conversationId,
    "scene_resolver",
    "stored",
    result.resolvedScene.resolvedSceneLabelZh,
  );

  return nextContext;
}

async function getConversationPracticeContext(
  db: D1Database,
  conversationId: string,
): Promise<ScenarioPracticeContext | null> {
  try {
    const row = await db
      .prepare(
        `SELECT practice_mode, scenario_id, profile_chips_json,
            selected_profile_chip, selection_source, current_step,
            resolved_scene_source, resolved_scene_label_zh,
            resolved_scene_summary_zh, resolved_partner_role,
            resolved_user_goal_zh
          FROM conversation_scenario_contexts
          WHERE conversation_id = ?
          LIMIT 1`,
      )
      .bind(conversationId)
      .first<ConversationPracticeContextRow>();

    if (!row) {
      return null;
    }

    return parseScenarioPracticeContext(
      {
        mode: row.practice_mode,
        scenarioId: row.scenario_id ?? undefined,
        profileChips: parseScenarioContextJsonArray(row.profile_chips_json),
        selectedProfileChip: row.selected_profile_chip ?? undefined,
        selectionSource: row.selection_source ?? undefined,
        currentStep: row.current_step,
        resolvedSceneSource: row.resolved_scene_source ?? undefined,
        resolvedSceneLabelZh: row.resolved_scene_label_zh ?? undefined,
        resolvedSceneSummaryZh: row.resolved_scene_summary_zh ?? undefined,
        resolvedPartnerRole: row.resolved_partner_role ?? undefined,
        resolvedUserGoalZh: row.resolved_user_goal_zh ?? undefined,
      },
      { allowResolvedScene: true },
    );
  } catch (error) {
    if (isMissingPracticeContextTableError(error)) {
      return null;
    }

    throw error;
  }
}

async function getConversationPracticeTarget(
  db: D1Database,
  conversationId: string,
): Promise<ConversationPracticeTarget | null> {
  try {
    const row = await db
      .prepare(
        `SELECT target_source, target_expression, usage_zh,
            source_saved_expression_id, source_scenario_label
          FROM conversation_practice_targets
          WHERE conversation_id = ?
          LIMIT 1`,
      )
      .bind(conversationId)
      .first<ConversationPracticeTargetRow>();

    if (
      !row ||
      row.target_source !== "saved_expression" ||
      !row.target_expression.trim() ||
      !row.usage_zh.trim()
    ) {
      return null;
    }

    return {
      source: "saved_expression",
      targetExpression: row.target_expression.trim(),
      usageZh: row.usage_zh.trim(),
      ...(row.source_scenario_label?.trim()
        ? { sourceScenarioLabel: row.source_scenario_label.trim() }
        : {}),
    };
  } catch (error) {
    if (isMissingPracticeTargetTableError(error)) {
      return null;
    }

    throw error;
  }
}

async function persistScenarioContextFromTranscript({
  db,
  owner,
  conversationId,
  transcriptRows,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
}) {
  const existingContext = await getConversationPracticeContext(db, conversationId);

  if (existingContext) {
    logPostProcess(conversationId, "scenario_context", "skipped", "already set");
    return;
  }

  const sourceText = buildScenarioIntentTranscriptText(transcriptRows);

  if (!sourceText) {
    logPostProcess(conversationId, "scenario_context", "skipped", "no user text");
    return;
  }

  try {
    const transcriptTargetLanguageName = extractUserFactCandidates({
      transcriptRows,
    }).find((candidate) => candidate.factKey === "target_language")?.factValue;
    const knownTargetLanguageName =
      transcriptTargetLanguageName ??
      (await getCurrentTargetLanguageFactValue(db, owner));
    const intent = await parseScenarioIntentWithGemini({
      knownTargetLanguageName,
      nativeLanguageName: "Chinese (Mandarin)",
      userText: sourceText,
    });

    if (intent.status !== "ready" || !intent.scenarioId) {
      logPostProcess(
        conversationId,
        "scenario_context",
        "skipped",
        intent.reason ?? intent.status,
      );
      return;
    }

    await persistConversationPracticeContext(
      db,
      conversationId,
      createScenarioPresetPracticeContext({
        scenarioId: intent.scenarioId,
        selectionSource: "auto",
      }),
      Date.now(),
    );
    logPostProcess(
      conversationId,
      "scenario_context",
      "stored",
      intent.scenarioId,
    );
  } catch (error) {
    console.error(
      "Scenario context extraction failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    logPostProcess(
      conversationId,
      "scenario_context",
      "failed",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}

function buildScenarioIntentTranscriptText(transcriptRows: TranscriptRow[]) {
  return transcriptRows
    .filter((row) => row.speaker === "user")
    .map((row) => row.text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, SCENARIO_INTENT_TRANSCRIPT_MAX_CHARS)
    .trim();
}

async function getCurrentTargetLanguageFactValue(
  db: D1Database,
  owner: MemoryOwner,
) {
  const row = await db
    .prepare(
      `SELECT fact_value
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
          AND fact_key = 'target_language'
        ORDER BY updated_at DESC
        LIMIT 1`,
    )
    .bind(owner.kind, owner.id)
    .first<Pick<UserFactRow, "fact_value">>();

  return row?.fact_value ?? null;
}

async function getLatestConversationScenarioContextForOwner(
  db: D1Database,
  owner: MemoryOwner,
  {
    minUpdatedAt = 0,
  }: {
    minUpdatedAt?: number;
  } = {},
): Promise<ScenarioPracticeContext | null> {
  try {
    const row = await db
      .prepare(
        `SELECT conversation_scenario_contexts.practice_mode,
            conversation_scenario_contexts.scenario_id,
            conversation_scenario_contexts.profile_chips_json,
            conversation_scenario_contexts.selected_profile_chip,
            conversation_scenario_contexts.selection_source,
            conversation_scenario_contexts.current_step,
            conversation_scenario_contexts.resolved_scene_source,
            conversation_scenario_contexts.resolved_scene_label_zh,
            conversation_scenario_contexts.resolved_scene_summary_zh,
            conversation_scenario_contexts.resolved_partner_role,
            conversation_scenario_contexts.resolved_user_goal_zh
          FROM conversation_scenario_contexts
          INNER JOIN conversations
            ON conversations.id = conversation_scenario_contexts.conversation_id
          WHERE conversations.owner_kind = ?
            AND conversations.owner_id = ?
            AND conversation_scenario_contexts.updated_at >= ?
          ORDER BY conversation_scenario_contexts.updated_at DESC
          LIMIT 1`,
      )
      .bind(owner.kind, owner.id, minUpdatedAt)
      .first<ConversationPracticeContextRow>();

    if (!row) {
      return null;
    }

    return parseScenarioPracticeContext(
      {
        mode: row.practice_mode,
        scenarioId: row.scenario_id ?? undefined,
        profileChips: parseScenarioContextJsonArray(row.profile_chips_json),
        selectedProfileChip: row.selected_profile_chip ?? undefined,
        selectionSource: row.selection_source ?? undefined,
        currentStep: row.current_step,
        resolvedSceneSource: row.resolved_scene_source ?? undefined,
        resolvedSceneLabelZh: row.resolved_scene_label_zh ?? undefined,
        resolvedSceneSummaryZh: row.resolved_scene_summary_zh ?? undefined,
        resolvedPartnerRole: row.resolved_partner_role ?? undefined,
        resolvedUserGoalZh: row.resolved_user_goal_zh ?? undefined,
      },
      { allowResolvedScene: true },
    );
  } catch (error) {
    if (isMissingPracticeContextTableError(error)) {
      return null;
    }

    throw error;
  }
}

function getVerifiedFactUpdatedAt(
  facts: VerifiedUserFact[],
  key: string,
) {
  return facts.find((fact) => fact.key === key)?.updatedAt ?? 0;
}

function parseScenarioContextJsonArray(value: string | null) {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function listFeedbackReportTranscriptRows(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const result = await db
    .prepare(
      `SELECT transcript_chunks.id,
          transcript_chunks.client_message_id AS clientMessageId,
          transcript_chunks.sequence,
          transcript_chunks.speaker,
          transcript_chunks.text
        FROM transcript_chunks
        INNER JOIN conversations
          ON conversations.id = transcript_chunks.conversation_id
        WHERE transcript_chunks.conversation_id = ?
          AND conversations.owner_kind = ?
          AND conversations.owner_id = ?
        ORDER BY transcript_chunks.sequence ASC, transcript_chunks.created_at ASC`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .all<TranscriptRow>();

  return ((result.results ?? []) as TranscriptRow[]).filter((row) =>
    row.text.trim(),
  );
}

function buildFeedbackReportSourceTurns(
  sttTurns: PostSessionSttTurnRow[],
  transcriptRows: TranscriptRow[] = [],
): FeedbackReportSourceTurn[] {
  const agentPromptByUserClientMessageId =
    buildPreviousAgentTextByUserClientMessageId(transcriptRows);

  return sttTurns
    .map((turn): FeedbackReportSourceTurn | null => {
      const sttText = getUsableSttText(
        (turn.normalized_stt_text ?? turn.stt_text ?? "").trim(),
      );
      const liveText = turn.live_text.trim();
      const sourceText =
        turn.status === "ready" && sttText ? sttText : getUsableLiveText(liveText);

      if (!sourceText) {
        return null;
      }

      return {
        sequence: turn.sequence,
        agentPromptText: agentPromptByUserClientMessageId.get(
          turn.source_client_message_id,
        ),
        sttText: sourceText,
        liveText,
        vadMetadata: parseStoredUserTurnVadMetadata(turn.vad_metadata_json),
      };
    })
    .filter((turn): turn is FeedbackReportSourceTurn => Boolean(turn));
}

function buildPreviousAgentTextByUserClientMessageId(
  transcriptRows: TranscriptRow[],
) {
  const result = new Map<string, string>();
  let previousAgentText = "";

  for (const row of transcriptRows) {
    const text = getUsableAgentPromptText(row.text);

    if (row.speaker === "agent") {
      if (text) {
        previousAgentText = text;
      }
      continue;
    }

    if (row.speaker === "user" && previousAgentText) {
      result.set(row.clientMessageId, previousAgentText);
    }
  }

  return result;
}

function getUsableAgentPromptText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length < 8) {
    return "";
  }

  return normalized.slice(0, 600);
}

function getUsableSttText(value: string) {
  return value.length >= 8 ? value : "";
}

function getUsableLiveText(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length < 20) {
    return "";
  }

  return normalized;
}

function parseStoredUserTurnVadMetadata(value: string | null) {
  if (!value) {
    return undefined;
  }

  try {
    return normalizeUserTurnVadMetadata(JSON.parse(value)) ?? undefined;
  } catch {
    return undefined;
  }
}

function getSttJobStatus(
  turns: PostSessionSttTurnRow[],
  inputAudioTurnCount: number,
): SttJobStatus {
  if (turns.some((turn) => turn.status === "ready")) {
    return "ready";
  }

  if (turns.some((turn) => turn.status === "failed")) {
    return "failed";
  }

  return inputAudioTurnCount > 0 ? "skipped" : "skipped";
}

async function persistPostSessionSttTurns({
  db,
  owner,
  conversationId,
  transcriptRows,
  sttResults,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  sttResults: PostSessionSttTurnResult[];
}) {
  if (!sttResults.length) {
    return;
  }

  const now = Date.now();
  const liveTextByClientMessageId = new Map(
    transcriptRows
      .filter((row) => row.speaker === "user")
      .map((row) => [row.clientMessageId, row.text]),
  );

  await db.batch(
    sttResults.map((result) =>
      db
        .prepare(
          `INSERT INTO post_session_stt_turns (
            id, conversation_id, owner_kind, owner_id, source_client_message_id,
            sequence, provider, model, language_code, phrase_set_version,
            audio_duration_ms, live_text, vad_metadata_json,
            stt_text, normalized_stt_text,
            status, error_text, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(conversation_id, source_client_message_id) DO UPDATE SET
            sequence = excluded.sequence,
            provider = excluded.provider,
            model = excluded.model,
            language_code = excluded.language_code,
            phrase_set_version = excluded.phrase_set_version,
            audio_duration_ms = excluded.audio_duration_ms,
            live_text = excluded.live_text,
            vad_metadata_json = excluded.vad_metadata_json,
            stt_text = excluded.stt_text,
            normalized_stt_text = excluded.normalized_stt_text,
            status = excluded.status,
            error_text = excluded.error_text,
            updated_at = excluded.updated_at`,
        )
        .bind(
          crypto.randomUUID(),
          conversationId,
          owner.kind,
          owner.id,
          result.sourceClientMessageId,
          result.sequence,
          result.provider,
          result.model,
          result.languageCode,
          result.phraseSetVersion,
          result.audioDurationMs,
          liveTextByClientMessageId.get(result.sourceClientMessageId) ??
            result.liveText ??
            "",
          result.vadMetadata ? JSON.stringify(result.vadMetadata) : null,
          result.sttText,
          result.normalizedSttText,
          result.status,
          result.errorText,
          now,
          now,
        ),
    ),
  );
}

async function listPostSessionSttTurns(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const result = await db
    .prepare(
      `SELECT source_client_message_id, sequence, live_text, stt_text,
          vad_metadata_json, normalized_stt_text, status, error_text
        FROM post_session_stt_turns
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
        ORDER BY sequence ASC`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .all<PostSessionSttTurnRow>();

  return (result.results ?? []) as PostSessionSttTurnRow[];
}

async function writeFeedbackReport({
  db,
  owner,
  conversationId,
  model,
  status,
  report,
  errorText,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  model: string;
  status: "ready" | "failed" | "skipped";
  report: ConversationFeedbackReport | null;
  errorText: string | null;
}) {
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO conversation_feedback_reports (
        conversation_id, owner_kind, owner_id, status, model, report_json,
        error_text, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(conversation_id) DO UPDATE SET
        owner_kind = excluded.owner_kind,
        owner_id = excluded.owner_id,
        status = excluded.status,
        model = excluded.model,
        report_json = excluded.report_json,
        error_text = excluded.error_text,
        updated_at = excluded.updated_at`,
    )
    .bind(
      conversationId,
      owner.kind,
      owner.id,
      status,
      model,
      report ? JSON.stringify(report) : null,
      errorText,
      now,
      now,
    )
    .run();
}

async function getContinuityTranscriptRows({
  db,
  conversationId,
  transcriptRows,
  model,
}: {
  db: D1Database;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  model: string;
}) {
  try {
    const cleanupStartedAt = Date.now();
    logPostProcess(
      conversationId,
      "cleanup",
      "started",
      `${transcriptRows.length} chunks model=${model}`,
    );
    const cleanupResult = await cleanupTranscriptRows(transcriptRows, model);
    await writeTranscriptCleanup({
      db,
      conversationId,
      model,
      status: "ready",
      errorText: cleanupResult.warnings.length
        ? cleanupResult.warnings.join("; ").slice(0, 1000)
        : null,
      rows: cleanupResult.rows,
    });
    logPostProcess(
      conversationId,
      "cleanup",
      "ready",
      `changed=${cleanupResult.rows.filter((row) => row.changed).length} warnings=${cleanupResult.warnings.length} duration=${formatDurationMs(cleanupStartedAt)}`,
    );

    return {
      transcriptRows: applyCleanedTranscriptRows(transcriptRows, cleanupResult.rows),
      cleanupStatus: "ready" as const,
    };
  } catch (error) {
    console.error(
      "Transcript cleanup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    await writeTranscriptCleanup({
      db,
      conversationId,
      model,
      status: "failed",
      errorText: error instanceof Error ? error.message : "Transcript cleanup failed.",
      rows: [],
    });
    logPostProcess(
      conversationId,
      "cleanup",
      "failed",
      error instanceof Error ? error.message : "Transcript cleanup failed.",
    );

    return {
      transcriptRows,
      cleanupStatus: "failed" as const,
    };
  }
}

async function writeSessionSummaryFromTranscript({
  db,
  owner,
  conversationId,
  transcriptRows,
  model,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  model: string;
}): Promise<{ summaryStatus: SummaryJobStatus; summaryText: string | null }> {
  let summaryText: string | null = null;

  try {
    const summaryStartedAt = Date.now();
    logPostProcess(conversationId, "summary", "started", `model=${model}`);
    summaryText = await generateSessionSummary(transcriptRows, model);

    if (!summaryText) {
      await writeSummary({
        db,
        conversationId,
        owner,
        model,
        status: "skipped",
        summaryText: null,
        errorText: "Summary model returned empty text.",
      });
      logPostProcess(
        conversationId,
        "summary",
        "skipped",
        `duration=${formatDurationMs(summaryStartedAt)}`,
      );
      return { summaryStatus: "skipped", summaryText: null };
    }

    await writeSummary({
      db,
      conversationId,
      owner,
      model,
      status: "ready",
      summaryText,
      errorText: null,
    });
    logPostProcess(
      conversationId,
      "summary",
      "ready",
      `duration=${formatDurationMs(summaryStartedAt)}`,
    );
    return { summaryStatus: "ready", summaryText };
  } catch (error) {
    await writeSummary({
      db,
      conversationId,
      owner,
      model,
      status: "failed",
      summaryText: null,
      errorText: error instanceof Error ? error.message : "Summary generation failed.",
    });
    logPostProcess(
      conversationId,
      "summary",
      "failed",
      error instanceof Error ? error.message : "Summary generation failed.",
    );
    return { summaryStatus: "failed", summaryText: null };
  }
}

async function ensurePendingPostProcessJob(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const now = Date.now();
  const existing = await getPostProcessJob(db, owner, conversationId);

  if (
    existing?.status === "running" &&
    existing.lease_expires_at !== null &&
    existing.lease_expires_at > now
  ) {
    return existing;
  }

  await db
    .prepare(
      `INSERT INTO conversation_postprocess_jobs (
        conversation_id, owner_kind, owner_id, status,
        cleanup_status, summary_status, memory_status, adaptation_status,
        stt_status, feedback_report_status, attempts, lease_expires_at,
        last_error_text, created_at, updated_at
      ) VALUES (?, ?, ?, 'pending', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending', 0, NULL, NULL, ?, ?)
      ON CONFLICT(conversation_id) DO UPDATE SET
        owner_kind = excluded.owner_kind,
        owner_id = excluded.owner_id,
        status = 'pending',
        cleanup_status = 'pending',
        summary_status = 'pending',
        memory_status = 'pending',
        adaptation_status = 'pending',
        stt_status = 'pending',
        feedback_report_status = 'pending',
        lease_expires_at = NULL,
        last_error_text = NULL,
        updated_at = excluded.updated_at`,
    )
    .bind(conversationId, owner.kind, owner.id, now, now)
    .run();

  const job = await getPostProcessJob(db, owner, conversationId);
  if (!job) {
    throw new Error("Failed to create post-process job.");
  }

  return job;
}

async function ensurePostProcessJobExists(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const existing = await getPostProcessJob(db, owner, conversationId);

  if (existing) {
    return existing;
  }

  return ensurePendingPostProcessJob(db, owner, conversationId);
}

async function claimPostProcessJob({
  db,
  owner,
  conversationId,
  force,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  force: boolean;
}) {
  const now = Date.now();
  const leaseExpiresAt = now + POST_PROCESS_LEASE_MS;
  const result = await db
    .prepare(
      `UPDATE conversation_postprocess_jobs
        SET status = 'running',
            attempts = attempts + 1,
            lease_expires_at = ?,
            last_error_text = NULL,
            updated_at = ?
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
          AND (
            ? = 1
            OR status IN ('pending', 'failed')
            OR (status = 'running' AND (lease_expires_at IS NULL OR lease_expires_at <= ?))
          )`,
    )
    .bind(
      leaseExpiresAt,
      now,
      conversationId,
      owner.kind,
      owner.id,
      force ? 1 : 0,
      now,
    )
    .run();

  if (getD1ChangeCount(result) < 1) {
    return null;
  }

  return getPostProcessJob(db, owner, conversationId);
}

async function getPostProcessJob(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  return db
    .prepare(
      `SELECT conversation_id, owner_kind, owner_id, status,
          cleanup_status, summary_status, memory_status, adaptation_status,
          stt_status, feedback_report_status, attempts, lease_expires_at,
          last_error_text, created_at, updated_at
        FROM conversation_postprocess_jobs
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<ConversationPostProcessJobRow>();
}

async function updatePostProcessStepStatus({
  db,
  conversationId,
  step,
  status,
}: {
  db: D1Database;
  conversationId: string;
  step:
    | "cleanup"
    | "summary"
    | "memory"
    | "adaptation"
    | "stt"
    | "feedbackReport";
  status:
    | CleanupJobStatus
    | SummaryJobStatus
    | MemoryJobStatus
    | AdaptationJobStatus
    | SttJobStatus
    | FeedbackReportJobStatus;
}) {
  const column =
    step === "cleanup"
      ? "cleanup_status"
      : step === "summary"
        ? "summary_status"
        : step === "memory"
          ? "memory_status"
          : step === "adaptation"
            ? "adaptation_status"
            : step === "stt"
              ? "stt_status"
              : "feedback_report_status";

  await db
    .prepare(
      `UPDATE conversation_postprocess_jobs
        SET ${column} = ?,
            updated_at = ?
        WHERE conversation_id = ?`,
    )
    .bind(status, Date.now(), conversationId)
    .run();
}

function combineMemoryJobStatuses(
  ...statuses: MemoryJobStatus[]
): MemoryJobStatus {
  if (statuses.some((status) => status === "failed")) {
    return "failed";
  }

  if (statuses.some((status) => status === "stored")) {
    return "stored";
  }

  if (statuses.some((status) => status === "running")) {
    return "running";
  }

  if (statuses.some((status) => status === "pending")) {
    return "pending";
  }

  return "skipped";
}

async function finishPostProcessJob({
  db,
  conversationId,
  status,
  cleanupStatus,
  summaryStatus,
  memoryStatus,
  adaptationStatus,
  sttStatus,
  feedbackReportStatus,
  errorText,
}: {
  db: D1Database;
  conversationId: string;
  status: PostProcessJobStatus;
  cleanupStatus: CleanupJobStatus;
  summaryStatus: SummaryJobStatus;
  memoryStatus: MemoryJobStatus;
  adaptationStatus: AdaptationJobStatus;
  sttStatus: SttJobStatus;
  feedbackReportStatus: FeedbackReportJobStatus;
  errorText: string | null;
}) {
  await db
    .prepare(
      `UPDATE conversation_postprocess_jobs
        SET status = ?,
            cleanup_status = ?,
            summary_status = ?,
            memory_status = ?,
            adaptation_status = ?,
            stt_status = ?,
            feedback_report_status = ?,
            lease_expires_at = NULL,
            last_error_text = ?,
            updated_at = ?
        WHERE conversation_id = ?`,
    )
    .bind(
      status,
      cleanupStatus,
      summaryStatus,
      memoryStatus,
      adaptationStatus,
      sttStatus,
      feedbackReportStatus,
      errorText,
      Date.now(),
      conversationId,
    )
    .run();
}

async function failPostProcessJob({
  db,
  conversationId,
  errorText,
}: {
  db: D1Database;
  conversationId: string;
  errorText: string;
}) {
  await db
    .prepare(
      `UPDATE conversation_postprocess_jobs
        SET status = 'failed',
            lease_expires_at = NULL,
            last_error_text = ?,
            updated_at = ?
        WHERE conversation_id = ?`,
    )
    .bind(errorText.slice(0, 1000), Date.now(), conversationId)
    .run();
}

function serializePostProcessJob(
  job: ConversationPostProcessJobRow,
): ConversationPostProcessStatus {
  return {
    conversationId: job.conversation_id,
    status: job.status,
    cleanupStatus: job.cleanup_status,
    summaryStatus: job.summary_status,
    memoryStatus: job.memory_status,
    adaptationStatus: job.adaptation_status,
    sttStatus: job.stt_status,
    feedbackReportStatus: job.feedback_report_status,
    attempts: job.attempts,
    leaseExpiresAt: job.lease_expires_at,
    lastErrorText: job.last_error_text,
    updatedAt: job.updated_at,
  };
}

function buildPostProcessFailureText({
  cleanupStatus,
  summaryStatus,
  memoryStatus,
  adaptationStatus,
}: {
  cleanupStatus: CleanupJobStatus;
  summaryStatus: SummaryJobStatus;
  memoryStatus: MemoryJobStatus;
  adaptationStatus: AdaptationJobStatus;
}) {
  const failedSteps = [
    cleanupStatus === "failed" ? "cleanup" : null,
    summaryStatus === "failed" ? "summary" : null,
    memoryStatus === "failed" ? "memory" : null,
    adaptationStatus === "failed" ? "adaptation" : null,
  ].filter((step): step is string => Boolean(step));

  return failedSteps.length
    ? `Post-process failed steps: ${failedSteps.join(", ")}.`
    : null;
}

function logEndProcessing(
  conversationId: string,
  step: "end",
  status: string,
  detail?: string,
) {
  const suffix = detail ? ` (${detail})` : "";
  console.log(`[conversation-end:${conversationId.slice(0, 8)}] ${step} ${status}${suffix}`);
}

function logPostProcess(
  conversationId: string,
  step:
    | "job"
    | "transcript"
    | "cleanup"
    | "summary"
    | "hard_facts"
    | "scenario_context"
    | "scene_resolver"
    | "memory"
    | "adaptation"
    | "feedbackReport",
  status: string,
  detail?: string,
) {
  const suffix = detail ? ` (${detail})` : "";
  console.log(
    `[conversation-postprocess:${conversationId.slice(0, 8)}] ${step} ${status}${suffix}`,
  );
}

function formatDurationMs(startedAt: number) {
  return `${Date.now() - startedAt}ms`;
}

function getD1ChangeCount(result: D1Result) {
  const meta = result.meta as { changes?: unknown } | undefined;
  return typeof meta?.changes === "number" ? meta.changes : 1;
}

function applyCleanedTranscriptRows(
  transcriptRows: TranscriptRow[],
  cleanedRows: ValidatedTranscriptCleanupRow[],
): TranscriptRow[] {
  const cleanedTextBySourceId = new Map(
    cleanedRows.map((row) => [row.sourceTranscriptChunkId, row.cleanedText]),
  );

  return transcriptRows.map((row) => ({
    ...row,
    text: cleanedTextBySourceId.get(row.id) ?? row.text,
  }));
}

export async function claimGuestConversationForSignedInUser(
  request: NextRequest,
  conversationId: string,
) {
  const userOwner = await getSignedInOwner(request);
  const guestOwner = getGuestOwnerFromCookie(request);

  if (!userOwner) {
    throw new MemoryRequestError("Sign in is required.", 401);
  }

  if (!guestOwner) {
    throw new MemoryRequestError("Guest session is missing.", 403);
  }

  const db = await getMemoryDb();
  const conversation = await db
    .prepare(
      `SELECT owner_kind, owner_id
        FROM conversations
        WHERE id = ?
          AND (
            (owner_kind = ? AND owner_id = ?)
            OR (owner_kind = ? AND owner_id = ?)
          )
        LIMIT 1`,
    )
    .bind(
      conversationId,
      userOwner.kind,
      userOwner.id,
      guestOwner.kind,
      guestOwner.id,
    )
    .first<ConversationOwnerRow>();

  if (!conversation) {
    throw new MemoryRequestError("Conversation not found.", 404);
  }

  if (conversation.owner_kind === userOwner.kind && conversation.owner_id === userOwner.id) {
    return { claimed: false, ownerKind: userOwner.kind };
  }

  if (
    conversation.owner_kind !== guestOwner.kind ||
    conversation.owner_id !== guestOwner.id
  ) {
    throw new MemoryRequestError("Conversation not found.", 404);
  }

  const now = Date.now();
  const guestFactsResult = await db
    .prepare(
      `SELECT fact_key, fact_label, fact_value, fact_value_norm, confidence,
          source_conversation_id, source_text, created_at, updated_at
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
        ORDER BY updated_at ASC`,
    )
    .bind(guestOwner.kind, guestOwner.id)
    .all<UserFactRow>();
  const guestFacts = (guestFactsResult.results ?? []) as UserFactRow[];
  const userFactTombstones = await getFactTombstones(db, userOwner);
  const guestSoftMemories = await getGuestSoftMemoriesForClaim(
    db,
    guestOwner,
    conversationId,
  );
  const guestAdaptations = await getGuestAdaptationsForClaim(
    db,
    guestOwner,
    conversationId,
  );
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE conversations
          SET owner_kind = ?,
              owner_id = ?,
              updated_at = ?
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(
        userOwner.kind,
        userOwner.id,
        now,
        conversationId,
        guestOwner.kind,
        guestOwner.id,
      ),
    db
      .prepare(
        `UPDATE session_summaries
          SET owner_kind = ?,
              owner_id = ?,
              updated_at = ?
          WHERE conversation_id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(
        userOwner.kind,
        userOwner.id,
        now,
        conversationId,
        guestOwner.kind,
        guestOwner.id,
      ),
    db
      .prepare(
        `UPDATE post_session_stt_turns
          SET owner_kind = ?,
              owner_id = ?,
              updated_at = ?
          WHERE conversation_id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(
        userOwner.kind,
        userOwner.id,
        now,
        conversationId,
        guestOwner.kind,
        guestOwner.id,
      ),
    db
      .prepare(
        `UPDATE conversation_feedback_reports
          SET owner_kind = ?,
              owner_id = ?,
              updated_at = ?
          WHERE conversation_id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(
        userOwner.kind,
        userOwner.id,
        now,
        conversationId,
        guestOwner.kind,
        guestOwner.id,
      ),
    db
      .prepare(
        `UPDATE conversation_postprocess_jobs
          SET owner_kind = ?,
              owner_id = ?,
              updated_at = ?
          WHERE conversation_id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(
        userOwner.kind,
        userOwner.id,
        now,
        conversationId,
        guestOwner.kind,
        guestOwner.id,
      ),
  ];

  for (const fact of guestFacts) {
    if (
      isFactValueBlockedByTombstone(
        userFactTombstones,
        makeFactTombstoneKey(fact.fact_key, fact.fact_value),
        fact.created_at,
      )
    ) {
      continue;
    }

    statements.push(
      db
        .prepare(
        `INSERT INTO user_facts (
            id, owner_kind, owner_id, fact_key, fact_label, fact_value, fact_value_norm,
            confidence, source_conversation_id, source_text, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(owner_kind, owner_id, fact_key, fact_value_norm) DO UPDATE SET
            fact_label = excluded.fact_label,
            fact_value = excluded.fact_value,
            confidence = excluded.confidence,
            source_conversation_id = excluded.source_conversation_id,
            source_text = excluded.source_text,
            updated_at = excluded.updated_at`,
        )
        .bind(
          crypto.randomUUID(),
          userOwner.kind,
          userOwner.id,
          fact.fact_key,
          fact.fact_label,
          fact.fact_value,
          fact.fact_value_norm ?? normalizeFactTombstoneValue(fact.fact_value),
          fact.confidence,
          fact.source_conversation_id ?? conversationId,
          fact.source_text ?? "",
          fact.created_at ?? now,
          now,
        ),
    );
  }

  if (guestFacts.length > 0) {
    statements.push(
      db
        .prepare(
          `DELETE FROM user_facts
            WHERE owner_kind = ?
              AND owner_id = ?`,
        )
        .bind(guestOwner.kind, guestOwner.id),
    );
  }

  await db.batch(statements);
  await claimGuestSoftMemoriesForSignedInUser({
    db,
    guestOwner,
    userOwner,
    conversationId,
    memories: guestSoftMemories,
  });
  await claimGuestAdaptationsForSignedInUser({
    db,
    guestOwner,
    userOwner,
    conversationId,
    errorPatterns: guestAdaptations.errorPatterns,
    styleSignals: guestAdaptations.styleSignals,
  });

  return { claimed: true, ownerKind: userOwner.kind };
}

async function getGuestSoftMemoriesForClaim(
  db: D1Database,
  guestOwner: MemoryOwner,
  conversationId: string,
) {
  try {
    const memories = await db
      .prepare(
        `SELECT id, memory_type, slot_key, summary, value_text, evidence_quote,
            confidence, sensitivity, source_count, first_seen_at, last_seen_at,
            expires_at, status, created_at, updated_at
          FROM user_memories
          WHERE owner_kind = ?
            AND owner_id = ?
            AND conversation_id = ?
            AND status = 'active'
          ORDER BY updated_at ASC`,
      )
      .bind(guestOwner.kind, guestOwner.id, conversationId)
      .all<UserMemoryRow>();

    return (memories.results ?? []) as UserMemoryRow[];
  } catch (error) {
    if (isMissingSoftMemoryTableError(error)) {
      return [];
    }

    throw error;
  }
}

async function claimGuestSoftMemoriesForSignedInUser({
  db,
  guestOwner,
  userOwner,
  conversationId,
  memories,
}: {
  db: D1Database;
  guestOwner: MemoryOwner;
  userOwner: MemoryOwner;
  conversationId: string;
  memories: UserMemoryRow[];
}) {
  if (!memories.length) {
    return;
  }

  const now = Date.now();

  for (const memory of memories) {
    await db
      .prepare(
        `INSERT INTO user_memories (
          id, owner_kind, owner_id, conversation_id, memory_type, slot_key,
          summary, value_text, evidence_quote, confidence, sensitivity,
          source_count, first_seen_at, last_seen_at, expires_at, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
        ON CONFLICT(owner_kind, owner_id, memory_type, slot_key) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          summary = excluded.summary,
          value_text = COALESCE(excluded.value_text, user_memories.value_text),
          evidence_quote = excluded.evidence_quote,
          confidence = MAX(user_memories.confidence, excluded.confidence),
          sensitivity = excluded.sensitivity,
          source_count = user_memories.source_count + excluded.source_count,
          last_seen_at = MAX(user_memories.last_seen_at, excluded.last_seen_at),
          expires_at = COALESCE(excluded.expires_at, user_memories.expires_at),
          status = 'active',
          updated_at = excluded.updated_at`,
      )
      .bind(
        crypto.randomUUID(),
        userOwner.kind,
        userOwner.id,
        conversationId,
        memory.memory_type,
        memory.slot_key,
        memory.summary,
        memory.value_text,
        memory.evidence_quote,
        memory.confidence,
        memory.sensitivity,
        memory.source_count,
        memory.first_seen_at,
        memory.last_seen_at,
        memory.expires_at,
        memory.created_at,
        now,
      )
      .run();

    const claimedMemory = await db
      .prepare(
        `SELECT id
          FROM user_memories
          WHERE owner_kind = ?
            AND owner_id = ?
            AND memory_type = ?
            AND slot_key = ?
          LIMIT 1`,
      )
      .bind(userOwner.kind, userOwner.id, memory.memory_type, memory.slot_key)
      .first<{ id: string }>();

    if (claimedMemory) {
      await maybeUpsertInterestProfile({
        db,
        owner: userOwner,
        candidate: {
          memoryType: memory.memory_type,
          slotKey: memory.slot_key,
          summary: memory.summary,
          valueText: memory.value_text,
          evidenceQuote: memory.evidence_quote,
          confidence: memory.confidence,
          sensitivity: memory.sensitivity,
          ttlDays: null,
          sourceSpeaker: "user",
          category: null,
        },
        memoryId: claimedMemory.id,
        now,
        sourceCount: memory.source_count,
      });
      await writeMemoryAudit({
        db,
        owner: userOwner,
        conversationId,
        memoryId: claimedMemory.id,
        action: "claim",
        reason: "guest_conversation_claimed",
        candidate: null,
        before: memory,
        after: { ...memory, owner_kind: userOwner.kind, owner_id: userOwner.id },
      });
    }

    await db
      .prepare(
        `DELETE FROM user_memories
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(memory.id, guestOwner.kind, guestOwner.id)
      .run();

    if (memory.memory_type === "interest") {
      await db
        .prepare(
          `DELETE FROM interest_profile
            WHERE owner_kind = ?
              AND owner_id = ?
              AND interest_key = ?`,
        )
        .bind(
          guestOwner.kind,
          guestOwner.id,
          memory.slot_key.replace(/^interest_/, ""),
        )
        .run();
    }
  }

  await db
    .prepare(
      `UPDATE memory_audit_log
        SET owner_kind = ?,
            owner_id = ?
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?`,
    )
    .bind(
      userOwner.kind,
      userOwner.id,
      conversationId,
      guestOwner.kind,
      guestOwner.id,
    )
    .run();
}

async function getGuestAdaptationsForClaim(
  db: D1Database,
  guestOwner: MemoryOwner,
  conversationId: string,
) {
  try {
    const errorPatterns = await db
      .prepare(
        `SELECT id, pattern_key, category, description, bad_example, good_example,
            explanation, evidence_quote, occurrence_count, severity, confidence,
            source_count, first_seen_at, last_seen_at, status, created_at, updated_at
          FROM error_patterns
          WHERE owner_kind = ?
            AND owner_id = ?
            AND conversation_id = ?
            AND status IN ('candidate', 'active')
          ORDER BY updated_at ASC`,
      )
      .bind(guestOwner.kind, guestOwner.id, conversationId)
      .all<ErrorPatternRow>();
    const styleSignals = await db
      .prepare(
        `SELECT id, signal_key, signal_type, summary, value_text, value_num,
            evidence_quote, evidence_mode, confidence, source_count, first_seen_at,
            last_seen_at, status, created_at, updated_at
          FROM style_adaptation_signals
          WHERE owner_kind = ?
            AND owner_id = ?
            AND conversation_id = ?
            AND status IN ('candidate', 'active')
          ORDER BY updated_at ASC`,
      )
      .bind(guestOwner.kind, guestOwner.id, conversationId)
      .all<StyleAdaptationSignalRow>();

    return {
      errorPatterns: (errorPatterns.results ?? []) as ErrorPatternRow[],
      styleSignals: (styleSignals.results ?? []) as StyleAdaptationSignalRow[],
    };
  } catch (error) {
    if (isMissingAdaptationTableError(error)) {
      return {
        errorPatterns: [],
        styleSignals: [],
      };
    }

    throw error;
  }
}

async function claimGuestAdaptationsForSignedInUser({
  db,
  guestOwner,
  userOwner,
  conversationId,
  errorPatterns,
  styleSignals,
}: {
  db: D1Database;
  guestOwner: MemoryOwner;
  userOwner: MemoryOwner;
  conversationId: string;
  errorPatterns: ErrorPatternRow[];
  styleSignals: StyleAdaptationSignalRow[];
}) {
  if (!errorPatterns.length && !styleSignals.length) {
    return;
  }

  const now = Date.now();

  for (const pattern of errorPatterns) {
    await db
      .prepare(
        `INSERT INTO error_patterns (
          id, owner_kind, owner_id, conversation_id, pattern_key, category,
          description, bad_example, good_example, explanation, evidence_quote,
          occurrence_count, severity, confidence, source_count, first_seen_at,
          last_seen_at, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_kind, owner_id, pattern_key) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          description = excluded.description,
          bad_example = COALESCE(excluded.bad_example, error_patterns.bad_example),
          good_example = COALESCE(excluded.good_example, error_patterns.good_example),
          explanation = COALESCE(excluded.explanation, error_patterns.explanation),
          evidence_quote = excluded.evidence_quote,
          occurrence_count = error_patterns.occurrence_count + excluded.occurrence_count,
          severity = MAX(error_patterns.severity, excluded.severity),
          confidence = MAX(error_patterns.confidence, excluded.confidence),
          source_count = error_patterns.source_count + excluded.source_count,
          last_seen_at = MAX(error_patterns.last_seen_at, excluded.last_seen_at),
          status = CASE
            WHEN error_patterns.status = 'active' OR excluded.status = 'active'
              THEN 'active'
            ELSE excluded.status
          END,
          updated_at = excluded.updated_at`,
      )
      .bind(
        crypto.randomUUID(),
        userOwner.kind,
        userOwner.id,
        conversationId,
        pattern.pattern_key,
        pattern.category,
        pattern.description,
        pattern.bad_example,
        pattern.good_example,
        pattern.explanation,
        pattern.evidence_quote,
        pattern.occurrence_count,
        pattern.severity,
        pattern.confidence,
        pattern.source_count,
        pattern.first_seen_at,
        pattern.last_seen_at,
        pattern.status,
        pattern.created_at,
        now,
      )
      .run();

    const claimedPattern = await db
      .prepare(
        `SELECT id
          FROM error_patterns
          WHERE owner_kind = ?
            AND owner_id = ?
            AND pattern_key = ?
          LIMIT 1`,
      )
      .bind(userOwner.kind, userOwner.id, pattern.pattern_key)
      .first<{ id: string }>();

    if (claimedPattern) {
      await insertAdaptationSourceIfNew({
        db,
        owner: userOwner,
        adaptationKind: "error_pattern",
        adaptationId: claimedPattern.id,
        conversationId,
        now,
      });
      await writeAdaptationAudit({
        db,
        owner: userOwner,
        conversationId,
        adaptationKind: "error_pattern",
        adaptationId: claimedPattern.id,
        action: "claim",
        reason: "guest_conversation_claimed",
        candidate: null,
        before: pattern,
        after: { ...pattern, owner_kind: userOwner.kind, owner_id: userOwner.id },
      });
    }

    await db
      .prepare(
        `DELETE FROM adaptation_sources
          WHERE adaptation_kind = 'error_pattern'
            AND adaptation_id = ?`,
      )
      .bind(pattern.id)
      .run();
    await db
      .prepare(
        `DELETE FROM error_patterns
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(pattern.id, guestOwner.kind, guestOwner.id)
      .run();
  }

  for (const signal of styleSignals) {
    await db
      .prepare(
        `INSERT INTO style_adaptation_signals (
          id, owner_kind, owner_id, conversation_id, signal_key, signal_type,
          summary, value_text, value_num, evidence_quote, evidence_mode,
          confidence, source_count, first_seen_at, last_seen_at, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_kind, owner_id, signal_key) DO UPDATE SET
          conversation_id = excluded.conversation_id,
          summary = excluded.summary,
          value_text = COALESCE(excluded.value_text, style_adaptation_signals.value_text),
          value_num = COALESCE(excluded.value_num, style_adaptation_signals.value_num),
          evidence_quote = excluded.evidence_quote,
          evidence_mode = excluded.evidence_mode,
          confidence = MAX(style_adaptation_signals.confidence, excluded.confidence),
          source_count = style_adaptation_signals.source_count + excluded.source_count,
          last_seen_at = MAX(style_adaptation_signals.last_seen_at, excluded.last_seen_at),
          status = CASE
            WHEN style_adaptation_signals.status = 'active' OR excluded.status = 'active'
              THEN 'active'
            ELSE excluded.status
          END,
          updated_at = excluded.updated_at`,
      )
      .bind(
        crypto.randomUUID(),
        userOwner.kind,
        userOwner.id,
        conversationId,
        signal.signal_key,
        signal.signal_type,
        signal.summary,
        signal.value_text,
        signal.value_num,
        signal.evidence_quote,
        signal.evidence_mode,
        signal.confidence,
        signal.source_count,
        signal.first_seen_at,
        signal.last_seen_at,
        signal.status,
        signal.created_at,
        now,
      )
      .run();

    const claimedSignal = await db
      .prepare(
        `SELECT id
          FROM style_adaptation_signals
          WHERE owner_kind = ?
            AND owner_id = ?
            AND signal_key = ?
          LIMIT 1`,
      )
      .bind(userOwner.kind, userOwner.id, signal.signal_key)
      .first<{ id: string }>();

    if (claimedSignal) {
      await insertAdaptationSourceIfNew({
        db,
        owner: userOwner,
        adaptationKind: "style_signal",
        adaptationId: claimedSignal.id,
        conversationId,
        now,
      });
      await writeAdaptationAudit({
        db,
        owner: userOwner,
        conversationId,
        adaptationKind: "style_signal",
        adaptationId: claimedSignal.id,
        action: "claim",
        reason: "guest_conversation_claimed",
        candidate: null,
        before: signal,
        after: { ...signal, owner_kind: userOwner.kind, owner_id: userOwner.id },
      });
    }

    await db
      .prepare(
        `DELETE FROM adaptation_sources
          WHERE adaptation_kind = 'style_signal'
            AND adaptation_id = ?`,
      )
      .bind(signal.id)
      .run();
    await db
      .prepare(
        `DELETE FROM style_adaptation_signals
          WHERE id = ?
            AND owner_kind = ?
            AND owner_id = ?`,
      )
      .bind(signal.id, guestOwner.kind, guestOwner.id)
      .run();
  }

  await db
    .prepare(
      `UPDATE adaptation_audit_log
        SET owner_kind = ?,
            owner_id = ?
        WHERE conversation_id = ?
          AND owner_kind = ?
          AND owner_id = ?`,
    )
    .bind(
      userOwner.kind,
      userOwner.id,
      conversationId,
      guestOwner.kind,
      guestOwner.id,
    )
    .run();
}

export function parseTranscriptChunks(value: unknown): TranscriptChunkInput[] {
  if (!Array.isArray(value)) {
    throw new MemoryRequestError("chunks must be an array.", 400);
  }

  const chunks = new Map<string, TranscriptChunkInput>();

  for (const rawChunk of value) {
    if (!rawChunk || typeof rawChunk !== "object") {
      throw new MemoryRequestError("Invalid transcript chunk.", 400);
    }

    const record = rawChunk as Record<string, unknown>;
    const clientMessageId = parseString(record.clientMessageId, "clientMessageId", 160);
    const sequence = record.sequence;
    const speaker = record.speaker;
    const text = normalizeTranscriptText(record.text);

    if (!Number.isInteger(sequence) || Number(sequence) < 0) {
      throw new MemoryRequestError("sequence must be a non-negative integer.", 400);
    }

    if (speaker !== "user" && speaker !== "agent") {
      throw new MemoryRequestError("speaker must be user or agent.", 400);
    }

    if (!text) {
      continue;
    }

    chunks.set(clientMessageId, {
      clientMessageId,
      sequence: Number(sequence),
      speaker,
      text,
    });
  }

  return Array.from(chunks.values()).sort((left, right) => left.sequence - right.sequence);
}

export function parsePostSessionSttAudioTurns(
  value: unknown,
): PostSessionSttAudioTurnInput[] {
  if (value == null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new MemoryRequestError("sttAudioTurns must be an array.", 400);
  }

  const turns = new Map<string, PostSessionSttAudioTurnInput>();
  let totalDurationMs = 0;

  for (const rawTurn of value) {
    if (!rawTurn || typeof rawTurn !== "object") {
      throw new MemoryRequestError("Invalid STT audio turn.", 400);
    }

    const record = rawTurn as Record<string, unknown>;
    const clientMessageId = parseString(
      record.clientMessageId,
      "clientMessageId",
      160,
    );
    const sequence = record.sequence;
    const sampleRate = record.sampleRate;
    const channelCount = record.channelCount;
    const encoding = record.encoding;
    const durationMs = record.durationMs;
    const liveText =
      typeof record.liveText === "string"
        ? record.liveText.replace(/\s+/g, " ").trim().slice(0, 6000)
        : undefined;
    const vadMetadata = normalizeUserTurnVadMetadata(record.vadMetadata);
    const pcm16Base64 = parseBase64Audio(record.pcm16Base64);

    if (!Number.isInteger(sequence) || Number(sequence) < 0) {
      throw new MemoryRequestError("STT audio sequence must be valid.", 400);
    }

    if (
      sampleRate !== STT_AUDIO_SAMPLE_RATE ||
      channelCount !== STT_AUDIO_CHANNEL_COUNT ||
      encoding !== STT_AUDIO_ENCODING
    ) {
      throw new MemoryRequestError("STT audio format is invalid.", 400);
    }

    if (
      !Number.isFinite(durationMs) ||
      Number(durationMs) <= 0 ||
      Number(durationMs) > STT_AUDIO_MAX_TURN_MS
    ) {
      continue;
    }

    if (totalDurationMs + Number(durationMs) > STT_AUDIO_MAX_TOTAL_MS) {
      continue;
    }

    totalDurationMs += Number(durationMs);
    turns.set(clientMessageId, {
      clientMessageId,
      sequence: Number(sequence),
      liveText: liveText || undefined,
      sampleRate: STT_AUDIO_SAMPLE_RATE,
      channelCount: STT_AUDIO_CHANNEL_COUNT,
      encoding: STT_AUDIO_ENCODING,
      durationMs: Math.round(Number(durationMs)),
      vadMetadata: vadMetadata ?? undefined,
      pcm16Base64,
    });
  }

  return Array.from(turns.values()).sort((left, right) => left.sequence - right.sequence);
}

export function memoryErrorResponse(error: unknown) {
  if (error instanceof MemoryRequestError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  if (isTransientD1Error(error)) {
    console.error(
      "Memory API transient error:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json(
      { error: "Memory storage is busy. Please retry." },
      { status: 503 },
    );
  }

  console.error(
    "Memory API error:",
    error instanceof Error ? error.message : "Unknown error",
  );

  return NextResponse.json({ error: "Memory request failed." }, { status: 500 });
}

function isTransientD1Error(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /SQLITE_BUSY|database is locked|D1_.*busy/i.test(message);
}

async function requireConversationForOwner(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const conversation = await db
    .prepare(
      `SELECT owner_kind, owner_id
        FROM conversations
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<ConversationOwnerRow>();

  if (!conversation) {
    throw new MemoryRequestError("Conversation not found.", 404);
  }

  return conversation;
}

async function requireConversationForOwnerWithStatus(
  db: D1Database,
  owner: MemoryOwner,
  conversationId: string,
) {
  const conversation = await db
    .prepare(
      `SELECT owner_kind, owner_id, status
        FROM conversations
        WHERE id = ?
          AND owner_kind = ?
          AND owner_id = ?
        LIMIT 1`,
    )
    .bind(conversationId, owner.kind, owner.id)
    .first<ConversationForOwnerRow>();

  if (!conversation) {
    throw new MemoryRequestError("Conversation not found.", 404);
  }

  return conversation;
}

async function getVerifiedFactsForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<VerifiedUserFact[]> {
  const facts = await db
    .prepare(
      `SELECT fact_key, fact_label, fact_value, confidence, updated_at
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
        ORDER BY updated_at DESC
        LIMIT ?`,
    )
    .bind(owner.kind, owner.id, MAX_PREVIOUS_FACTS)
    .all<UserFactRow>();

  return ((facts.results ?? []) as UserFactRow[]).map((fact) => ({
    key: fact.fact_key,
    label: fact.fact_label,
    value: fact.fact_value,
    confidence: fact.confidence,
    updatedAt: fact.updated_at,
  }));
}

async function getSoftContinuityMemoriesForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<SoftContinuityMemory[]> {
  try {
    const now = Date.now();
    const memories = await db
      .prepare(
        `SELECT id, memory_type, summary
          FROM user_memories
          WHERE owner_kind = ?
            AND owner_id = ?
            AND status = 'active'
            AND (expires_at IS NULL OR expires_at > ?)
          ORDER BY confidence DESC, last_seen_at DESC
          LIMIT ?`,
      )
      .bind(owner.kind, owner.id, now, MAX_PREVIOUS_SOFT_MEMORY_CANDIDATES)
      .all<{ id: string; memory_type: SoftMemoryType; summary: string }>();

    const continuityMemories: SoftContinuityMemory[] = [];

    for (const memory of (memories.results ?? []) as {
      id: string;
      memory_type: SoftMemoryType;
      summary: string;
    }[]) {
      const summary = memory.summary.trim();

      if (!summary) {
        continue;
      }

      if (isUnsafeSoftMemorySummary(summary)) {
        await archiveUnsafeSoftMemory({
          db,
          memoryId: memory.id,
          now,
        });
        continue;
      }

      continuityMemories.push({
        type: memory.memory_type,
        summary,
      });

      if (continuityMemories.length >= MAX_PREVIOUS_SOFT_MEMORIES) {
        break;
      }
    }

    return continuityMemories;
  } catch (error) {
    if (isMissingSoftMemoryTableError(error)) {
      return [];
    }

    throw error;
  }
}

async function archiveUnsafeSoftMemory({
  db,
  memoryId,
  now,
}: {
  db: D1Database;
  memoryId: string;
  now: number;
}) {
  try {
    await db
      .prepare(
        `UPDATE user_memories
          SET status = 'archived',
              updated_at = ?
          WHERE id = ?
            AND status = 'active'`,
      )
      .bind(now, memoryId)
      .run();
    await db
      .prepare(
        `UPDATE interest_profile
          SET status = 'archived',
              updated_at = ?
          WHERE source_memory_id = ?
            AND status = 'active'`,
      )
      .bind(now, memoryId)
      .run();
  } catch (error) {
    console.error(
      "Failed to archive unsafe soft memory:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}

async function getRecastErrorPatternsForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<RecastErrorPattern[]> {
  try {
    const patterns = await db
      .prepare(
        `SELECT category, description, good_example, occurrence_count,
            severity, confidence, source_count, last_seen_at, status
          FROM error_patterns
          WHERE owner_kind = ?
            AND owner_id = ?
            AND status = 'active'
          ORDER BY confidence DESC, source_count DESC, occurrence_count DESC, last_seen_at DESC
          LIMIT ?`,
      )
      .bind(owner.kind, owner.id, MAX_RECAST_ERROR_PATTERN_CANDIDATES)
      .all<{
        category: ErrorPatternCategory;
        description: string;
        good_example: string | null;
        occurrence_count: number;
        severity: number;
        confidence: number;
        source_count: number;
        last_seen_at: number;
        status: AdaptationStatus;
      }>();

    const candidates = (
      patterns.results ?? []
    ).map<RecastErrorPatternCandidate>((pattern) => ({
      category: pattern.category,
      description: pattern.description,
      goodExample: pattern.good_example,
      confidence: pattern.confidence,
      sourceCount: pattern.source_count,
      occurrenceCount: pattern.occurrence_count,
      severity: pattern.severity,
      lastSeenAt: pattern.last_seen_at,
      status: pattern.status,
    }));

    return selectTopRecastErrorPatterns(
      candidates,
      MAX_PREVIOUS_RECAST_ERROR_PATTERNS,
    );
  } catch (error) {
    if (isMissingAdaptationTableError(error)) {
      return [];
    }

    throw error;
  }
}

async function getPromptStyleAdaptationSignalsForOwner(
  db: D1Database,
  owner: MemoryOwner,
): Promise<PromptStyleAdaptationSignal[]> {
  try {
    const signals = await db
      .prepare(
        `SELECT signal_type, value_text, value_num, confidence, source_count,
            last_seen_at, status, evidence_mode
          FROM style_adaptation_signals
          WHERE owner_kind = ?
            AND owner_id = ?
            AND status = 'active'
            AND evidence_mode = 'explicit_user'
            AND signal_type IN ('correction_density', 'correction_preference')
          ORDER BY confidence DESC, source_count DESC, last_seen_at DESC
          LIMIT ?`,
      )
      .bind(owner.kind, owner.id, MAX_STYLE_ADAPTATION_SIGNAL_CANDIDATES)
      .all<{
        signal_type: StyleSignalType;
        value_text: string | null;
        value_num: number | null;
        confidence: number;
        source_count: number;
        last_seen_at: number;
        status: AdaptationStatus;
        evidence_mode: StyleSignalEvidenceMode;
      }>();

    const candidates = (
      signals.results ?? []
    ).map<PromptStyleAdaptationSignalCandidate>((signal) => ({
      signalType: signal.signal_type,
      valueText: signal.value_text,
      valueNum: signal.value_num,
      confidence: signal.confidence,
      sourceCount: signal.source_count,
      lastSeenAt: signal.last_seen_at,
      status: signal.status,
      evidenceMode: signal.evidence_mode,
    }));

    return selectTopPromptStyleAdaptationSignals(
      candidates,
      MAX_PREVIOUS_STYLE_ADAPTATION_SIGNALS,
    );
  } catch (error) {
    if (isMissingAdaptationTableError(error)) {
      return [];
    }

    throw error;
  }
}

async function persistSoftMemoriesFromTranscript({
  db,
  owner,
  conversationId,
  transcriptRows,
  sessionSummary,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  sessionSummary: string | null;
}) {
  const userTexts = transcriptRows
    .filter((row) => row.speaker === "user")
    .map((row) => row.text.trim())
    .filter(Boolean);

  if (!userTexts.length) {
    return "skipped" as const;
  }

  try {
    const modelCandidates = await generateSoftMemoryCandidates({
      db,
      owner,
      transcriptRows,
      sessionSummary,
    });
    const rawCandidates = dedupeSoftMemoryCandidates([
      ...modelCandidates,
      ...extractHeuristicSoftMemoryCandidates(userTexts),
    ]);
    const tombstoneKeys = await getMemoryTombstoneKeys(db, owner);
    const verifiedFacts = await getVerifiedFactsForOwner(db, owner);
    const { accepted, rejected } = screenSoftMemoryCandidates({
      candidates: rawCandidates,
      userTexts,
      transcriptTurns: transcriptRows.map((row) => ({
        speaker: row.speaker,
        text: row.text,
      })),
      verifiedFacts,
      tombstoneKeys,
    });

    await writeRejectedMemoryAudits({
      db,
      owner,
      conversationId,
      rejected,
    });

    if (!accepted.length) {
      return "skipped" as const;
    }

    for (const candidate of accepted) {
      await upsertSoftMemoryCandidate({
        db,
        owner,
        conversationId,
        candidate,
      });
    }

    return "stored" as const;
  } catch (error) {
    if (isMissingSoftMemoryTableError(error)) {
      return "failed" as const;
    }

    throw error;
  }
}

async function generateSoftMemoryCandidates({
  db,
  owner,
  transcriptRows,
  sessionSummary,
}: {
  db: D1Database;
  owner: MemoryOwner;
  transcriptRows: TranscriptRow[];
  sessionSummary: string | null;
}) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model =
    process.env.GEMINI_MEMORY_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_MEMORY_MODEL;
  const verifiedFacts = await getVerifiedFactsForOwner(db, owner);
  const transcript = clipFromEnd(
    transcriptRows
      .map((row) => `${row.speaker === "user" ? "user" : "alex"}: ${row.text}`)
      .join("\n"),
    SOFT_MEMORY_MAX_INPUT_CHARS,
  );
  const verifiedFactLines = formatVerifiedFactLines(verifiedFacts);

  const prompt = `
You extract soft continuity memories for Alex, an English-speaking companion.

These are not verified facts. Verified facts are handled separately and are the only source for direct questions about favorites, names, goals, and personal facts.

Return JSON only:
{
  "memories": [
    {
      "memory_type": "profile|interest|episode|learning",
      "slot_key": "normalized_snake_case_key",
      "summary": "one natural sentence useful for future continuity",
      "value_text": "short value or null",
      "evidence_quote": "short exact quote from a user turn",
      "confidence": 0.0,
      "evidence_mode": "direct_user|contextual_confirmation",
      "sensitivity": "none|low|high",
      "ttl_days": null,
      "source_speaker": "user",
      "category": "optional short category or null"
    }
  ]
}

Rules:
- Extract at most 6 high-value memories.
- The summary must describe the user, not Alex. Never write summaries such as "Alex likes..." or "the assistant prefers...".
- Prefer direct_user evidence: the key entity appears in the user's evidence_quote.
- Use contextual_confirmation only for interest/episode memories where Alex mentioned the entity in the immediate context and the user meaningfully confirmed, liked, or reacted to it. Set confidence no higher than 0.86.
- Do not use contextual_confirmation for bare confirmations such as "yes", "yeah", "okay", or "right".
- Alex's guesses alone are not evidence.
- Do not output high-sensitivity personal data, secrets, credentials, exact addresses, financial data, detailed health data, explicit sexual data, legal confessions, or private family conflict.
- Do not store memory-test questions such as "what is my favorite..." or "do you remember..."
- Do not store ASR filler like left, right, no, yes, okay, maybe.
- Use interest for shows, hobbies, media, sports, food, places, and recurring topics the user seems to want to discuss.
- Use episode for recent events or open loops that are useful next time; episode should usually have ttl_days between 7 and 45.
- Use learning for broad speaking goals or practice themes, not one-off mistakes.
- Use profile only for low-sensitivity stable context that is useful for conversation continuity.
- Do not store favorite/name/goal facts as soft memories; verified facts handle them separately.
- Do not duplicate verified facts as interest/profile memories.
- If evidence is weak, omit the item.

Verified facts already stored:
${verifiedFactLines}

Session summary:
${sessionSummary ?? "none"}

Transcript:
${transcript}
`.trim();

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      maxOutputTokens: SOFT_MEMORY_MAX_OUTPUT_TOKENS,
      temperature: 0,
    },
  });

  return parseSoftMemoryExtractionResponse(response.text);
}

function formatVerifiedFactLines(verifiedFacts: VerifiedUserFact[]) {
  const valuesByLabel = new Map<string, string[]>();

  for (const fact of verifiedFacts) {
    const label = fact.label.trim();
    const value = fact.value.trim();

    if (!label || !value) {
      continue;
    }

    const values = valuesByLabel.get(label) ?? [];

    if (!values.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
      values.push(value);
    }

    valuesByLabel.set(label, values);
  }

  if (!valuesByLabel.size) {
    return "none";
  }

  return Array.from(valuesByLabel.entries())
    .map(([label, values]) => `- ${label}: ${values.join("; ")}`)
    .join("\n");
}

async function getMemoryTombstoneKeys(db: D1Database, owner: MemoryOwner) {
  const now = Date.now();
  const tombstones = await db
    .prepare(
      `SELECT memory_type, slot_key
        FROM memory_tombstones
        WHERE owner_kind = ?
          AND owner_id = ?
          AND (expires_at IS NULL OR expires_at > ?)`,
    )
    .bind(owner.kind, owner.id, now)
    .all<MemoryTombstoneRow>();

  return new Set(
    ((tombstones.results ?? []) as MemoryTombstoneRow[]).map((row) =>
      makeTombstoneKey(row.memory_type, row.slot_key),
    ),
  );
}

async function getFactTombstones(db: D1Database, owner: MemoryOwner) {
  const now = Date.now();

  try {
    const tombstones = await db
      .prepare(
        `SELECT fact_key, fact_value_norm, created_at
          FROM fact_tombstones
          WHERE owner_kind = ?
            AND owner_id = ?
            AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .bind(owner.kind, owner.id, now)
      .all<FactTombstoneRow>();

    return new Map(
      ((tombstones.results ?? []) as FactTombstoneRow[]).map((row) => [
        makeFactTombstoneKey(row.fact_key, row.fact_value_norm),
        row.created_at,
      ]),
    );
  } catch (error) {
    if (isMissingFactTombstoneTableError(error)) {
      return new Map<string, number>();
    }

    throw error;
  }
}

function isFactValueBlockedByTombstone(
  tombstones: Map<string, number>,
  tombstoneKey: string,
  evidenceCreatedAt?: number,
) {
  const tombstoneCreatedAt = tombstones.get(tombstoneKey);

  if (typeof tombstoneCreatedAt !== "number") {
    return false;
  }

  if (typeof evidenceCreatedAt !== "number") {
    return true;
  }

  return tombstoneCreatedAt >= evidenceCreatedAt;
}

async function upsertSoftMemoryCandidate({
  db,
  owner,
  conversationId,
  candidate,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  candidate: SoftMemoryCandidate;
}) {
  const existing = await db
    .prepare(
      `SELECT id, memory_type, slot_key, summary, value_text, evidence_quote,
          confidence, sensitivity, source_count, first_seen_at, last_seen_at,
          expires_at, status, created_at, updated_at
        FROM user_memories
        WHERE owner_kind = ?
          AND owner_id = ?
          AND memory_type = ?
          AND slot_key = ?
        LIMIT 1`,
    )
    .bind(owner.kind, owner.id, candidate.memoryType, candidate.slotKey)
    .first<UserMemoryRow>();

  const now = Date.now();
  const expiresAt =
    candidate.ttlDays === null ? null : now + candidate.ttlDays * DAY_MS;

  if (existing && existing.status !== "active") {
    await writeMemoryAudit({
      db,
      owner,
      conversationId,
      memoryId: existing.id,
      action: "skip",
      reason: "existing_memory_not_active",
      candidate,
      before: existing,
      after: null,
    });
    return;
  }

  if (existing) {
    const sourceInserted = await insertMemorySourceIfNew({
      db,
      owner,
      memoryId: existing.id,
      conversationId,
      now,
    });

    if (!sourceInserted) {
      await writeMemoryAudit({
        db,
        owner,
        conversationId,
        memoryId: existing.id,
        action: "skip",
        reason: "source_conversation_already_recorded",
        candidate,
        before: existing,
        after: existing,
      });
      return;
    }

    const merged = mergeSoftMemorySnapshot({
      existing: {
        summary: existing.summary,
        valueText: existing.value_text,
        confidence: existing.confidence,
        sourceCount: existing.source_count,
        expiresAt: existing.expires_at,
      },
      candidate,
      candidateExpiresAt: expiresAt,
    });

    await db
      .prepare(
        `UPDATE user_memories
          SET conversation_id = ?,
              summary = ?,
              value_text = ?,
              evidence_quote = ?,
              confidence = ?,
              sensitivity = ?,
              source_count = ?,
              last_seen_at = ?,
              expires_at = ?,
              updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        conversationId,
        merged.summary,
        merged.valueText,
        candidate.evidenceQuote,
        merged.confidence,
        candidate.sensitivity,
        merged.sourceCount,
        now,
        merged.expiresAt,
        now,
        existing.id,
      )
      .run();

    const after = {
      ...existing,
      conversation_id: conversationId,
      summary: merged.summary,
      value_text: merged.valueText,
      evidence_quote: candidate.evidenceQuote,
      confidence: merged.confidence,
      sensitivity: candidate.sensitivity,
      source_count: merged.sourceCount,
      last_seen_at: now,
      expires_at: merged.expiresAt,
      updated_at: now,
    };

    await maybeUpsertInterestProfile({
      db,
      owner,
      candidate,
      memoryId: existing.id,
      now,
      sourceCount: merged.sourceCount,
    });
    await writeMemoryAudit({
      db,
      owner,
      conversationId,
      memoryId: existing.id,
      action: "update",
      reason: "same_type_slot",
      candidate,
      before: existing,
      after,
    });
    return;
  }

  const memoryId = crypto.randomUUID();

  await db
    .prepare(
      `INSERT INTO user_memories (
        id, owner_kind, owner_id, conversation_id, memory_type, slot_key,
        summary, value_text, evidence_quote, confidence, sensitivity,
        source_count, first_seen_at, last_seen_at, expires_at, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(
      memoryId,
      owner.kind,
      owner.id,
      conversationId,
      candidate.memoryType,
      candidate.slotKey,
      candidate.summary,
      candidate.valueText,
      candidate.evidenceQuote,
      candidate.confidence,
      candidate.sensitivity,
      now,
      now,
      expiresAt,
      now,
      now,
    )
    .run();

  const after = {
    id: memoryId,
    memory_type: candidate.memoryType,
    slot_key: candidate.slotKey,
    summary: candidate.summary,
    value_text: candidate.valueText,
    evidence_quote: candidate.evidenceQuote,
    confidence: candidate.confidence,
    sensitivity: candidate.sensitivity,
    source_count: 1,
    first_seen_at: now,
    last_seen_at: now,
    expires_at: expiresAt,
    status: "active",
    created_at: now,
    updated_at: now,
  };

  await insertMemorySourceIfNew({
    db,
    owner,
    memoryId,
    conversationId,
    now,
  });
  await maybeUpsertInterestProfile({
    db,
    owner,
    candidate,
    memoryId,
    now,
    sourceCount: 1,
  });
  await writeMemoryAudit({
    db,
    owner,
    conversationId,
    memoryId,
    action: "insert",
    reason: "accepted_soft_memory",
    candidate,
    before: null,
    after,
  });
}

async function insertMemorySourceIfNew({
  db,
  owner,
  memoryId,
  conversationId,
  now,
}: {
  db: D1Database;
  owner: MemoryOwner;
  memoryId: string;
  conversationId: string;
  now: number;
}) {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO memory_sources (
        memory_id, conversation_id, owner_kind, owner_id, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(memoryId, conversationId, owner.kind, owner.id, now)
    .run();

  return getD1ChangeCount(result) > 0;
}

async function maybeUpsertInterestProfile({
  db,
  owner,
  candidate,
  memoryId,
  now,
  sourceCount,
}: {
  db: D1Database;
  owner: MemoryOwner;
  candidate: SoftMemoryCandidate;
  memoryId: string;
  now: number;
  sourceCount: number;
}) {
  if (candidate.memoryType !== "interest") {
    return;
  }

  const interestKey = candidate.slotKey.replace(/^interest_/, "");
  const label = candidate.valueText ?? interestKey.replace(/_/g, " ");
  const weight = Math.min(1, 0.45 + candidate.confidence * 0.35 + sourceCount * 0.05);

  await db
    .prepare(
      `INSERT INTO interest_profile (
        id, owner_kind, owner_id, interest_key, label, category,
        weight, confidence, recurrence_count, first_seen_at, last_seen_at,
        source_memory_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      ON CONFLICT(owner_kind, owner_id, interest_key) DO UPDATE SET
        label = excluded.label,
        category = COALESCE(excluded.category, interest_profile.category),
        weight = excluded.weight,
        confidence = MAX(interest_profile.confidence, excluded.confidence),
        recurrence_count = interest_profile.recurrence_count + 1,
        last_seen_at = excluded.last_seen_at,
        source_memory_id = excluded.source_memory_id,
        status = 'active',
        updated_at = excluded.updated_at`,
    )
    .bind(
      crypto.randomUUID(),
      owner.kind,
      owner.id,
      interestKey,
      label,
      candidate.category,
      weight,
      candidate.confidence,
      sourceCount,
      now,
      now,
      memoryId,
      now,
      now,
    )
    .run();
}

async function writeRejectedMemoryAudits({
  db,
  owner,
  conversationId,
  rejected,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  rejected: { candidate: SoftMemoryCandidate; reason: string }[];
}) {
  for (const rejection of rejected) {
    await writeMemoryAudit({
      db,
      owner,
      conversationId,
      memoryId: null,
      action: "reject",
      reason: rejection.reason,
      candidate: rejection.candidate,
      before: null,
      after: null,
    });
  }
}

async function writeMemoryAudit({
  db,
  owner,
  conversationId,
  memoryId,
  action,
  reason,
  candidate,
  before,
  after,
  actorType = "system",
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string | null;
  memoryId: string | null;
  action: "insert" | "update" | "skip" | "reject" | "claim";
  reason: string;
  candidate: unknown | null;
  before: unknown;
  after: unknown;
  actorType?: MemoryAuditActorType;
}) {
  await db
    .prepare(
      `INSERT INTO memory_audit_log (
        id, owner_kind, owner_id, memory_id, conversation_id, action,
        reason, candidate_json, before_json, after_json, actor_type, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      owner.kind,
      owner.id,
      memoryId,
      conversationId,
      action,
      reason,
      candidate ? JSON.stringify(candidate) : null,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      actorType,
      Date.now(),
    )
    .run();
}

async function writeUserFactAuditSafely({
  db,
  owner,
  conversationId,
  action,
  reason,
  candidate,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  action: "insert" | "update" | "skip";
  reason: string;
  candidate: unknown;
}) {
  try {
    await writeMemoryAudit({
      db,
      owner,
      conversationId,
      memoryId: null,
      action,
      reason,
      candidate,
      before: null,
      after: null,
      actorType: "system",
    });
  } catch (error) {
    console.error(
      "User fact audit write failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}

async function persistAdaptationsFromTranscript({
  db,
  owner,
  conversationId,
  transcriptRows,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
}) {
  const userTexts = transcriptRows
    .filter((row) => row.speaker === "user")
    .map((row) => row.text.trim())
    .filter(Boolean);

  if (!userTexts.length) {
    return "skipped" as const;
  }

  try {
    const rawCandidates = await generateAdaptationCandidates(transcriptRows);
    const heuristicCandidates = extractHeuristicAdaptationCandidates(userTexts);
    const { acceptedErrorPatterns, acceptedStyleSignals, rejected } =
      screenAdaptationCandidates({
        errorPatterns: [
          ...rawCandidates.errorPatterns,
          ...heuristicCandidates.errorPatterns,
        ],
        styleSignals: [
          ...rawCandidates.styleSignals,
          ...heuristicCandidates.styleSignals,
        ],
        transcriptTurns: transcriptRows.map((row) => ({
          speaker: row.speaker,
          text: row.text,
        })),
      });

    await writeRejectedAdaptationAudits({
      db,
      owner,
      conversationId,
      rejected,
    });

    if (!acceptedErrorPatterns.length && !acceptedStyleSignals.length) {
      return "skipped" as const;
    }

    for (const candidate of acceptedErrorPatterns) {
      await upsertErrorPatternCandidate({
        db,
        owner,
        conversationId,
        candidate,
      });
    }

    for (const candidate of acceptedStyleSignals) {
      await upsertStyleSignalCandidate({
        db,
        owner,
        conversationId,
        candidate,
      });
    }

    return "stored" as const;
  } catch (error) {
    if (isMissingAdaptationTableError(error)) {
      return "failed" as const;
    }

    throw error;
  }
}

async function generateAdaptationCandidates(transcriptRows: TranscriptRow[]) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model =
    process.env.GEMINI_ADAPTATION_MODEL ??
    process.env.GEMINI_MEMORY_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_ADAPTATION_MODEL;
  const transcript = clipFromEnd(
    transcriptRows
      .map((row) => `${row.speaker === "user" ? "user" : "alex"}: ${row.text}`)
      .join("\n"),
    ADAPTATION_MAX_INPUT_CHARS,
  );
  const prompt = `
You extract storage-only adaptation signals for Alex, an English-speaking companion.

These signals are not prompt instructions yet. They will be reviewed through storage, source tracking, and audit logs before Alex uses them.

Return JSON only:
{
  "error_patterns": [
    {
      "pattern_key": "normalized_snake_case_key",
      "category": "grammar|lexical|fluency|pragmatic",
      "description": "specific recurring English issue",
      "bad_example": "short exact user example or null",
      "good_example": "natural corrected example or null",
      "explanation": "short plain explanation or null",
      "evidence_quotes": ["exact quote from user turn"],
      "occurrence_count": 1,
      "severity": 0.0,
      "confidence": 0.0,
      "source_speaker": "user"
    }
  ],
  "style_signals": [
    {
      "signal_key": "normalized_snake_case_key",
      "signal_type": "correction_density|correction_preference|initiative_level|humor_tolerance|warmth_level|response_length",
      "summary": "specific interaction preference or signal",
      "value_text": "short value or null",
      "value_num": 0.0,
      "evidence_quote": "exact quote from user turn",
      "confidence": 0.0,
      "evidence_mode": "explicit_user|behavioral",
      "source_speaker": "user"
    }
  ]
}

Rules:
- Extract at most 4 error patterns and 4 style signals.
- Use only exact user turns as evidence. Alex turns are not evidence.
- Error patterns must describe repeated or clearly useful language-learning patterns, not random single typos, ASR noise, or one-off slips.
- If an issue appears only once, include it only when it is a clear useful candidate and keep confidence conservative.
- Style signals can include explicit preferences like "correct me less" or repeated behavioral signs like enjoying jokes, but behavioral signals must be conservative.
- Do not extract hard facts, favorites, names, goals, interests, recent events, or soft memories here.
- Do not store memory-test questions such as "what is my favorite..." or "do you remember..."
- Do not store ASR filler like left, right, no, yes, okay, maybe.
- Do not output sensitive data, secrets, exact addresses, health details, legal confessions, or private family conflict.
- If evidence is weak, omit the item.

Transcript:
${transcript}
`.trim();

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      maxOutputTokens: ADAPTATION_MAX_OUTPUT_TOKENS,
      temperature: 0,
    },
  });

  return parseAdaptationExtractionResponse(response.text);
}

async function upsertErrorPatternCandidate({
  db,
  owner,
  conversationId,
  candidate,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  candidate: ErrorPatternCandidate;
}) {
  const existing = await db
    .prepare(
      `SELECT id, pattern_key, category, description, bad_example, good_example,
          explanation, evidence_quote, occurrence_count, severity, confidence,
          source_count, first_seen_at, last_seen_at, status, created_at, updated_at
        FROM error_patterns
        WHERE owner_kind = ?
          AND owner_id = ?
          AND pattern_key = ?
        LIMIT 1`,
    )
    .bind(owner.kind, owner.id, candidate.patternKey)
    .first<ErrorPatternRow>();

  const now = Date.now();

  if (existing && existing.status !== "candidate" && existing.status !== "active") {
    await writeAdaptationAudit({
      db,
      owner,
      conversationId,
      adaptationKind: "error_pattern",
      adaptationId: existing.id,
      action: "skip",
      reason: "existing_adaptation_not_active",
      candidate,
      before: existing,
      after: null,
    });
    return;
  }

  if (existing) {
    const sourceInserted = await insertAdaptationSourceIfNew({
      db,
      owner,
      adaptationKind: "error_pattern",
      adaptationId: existing.id,
      conversationId,
      now,
    });

    if (!sourceInserted) {
      await writeAdaptationAudit({
        db,
        owner,
        conversationId,
        adaptationKind: "error_pattern",
        adaptationId: existing.id,
        action: "skip",
        reason: "source_conversation_already_recorded",
        candidate,
        before: existing,
        after: existing,
      });
      return;
    }

    const merged = mergeErrorPatternSnapshot({
      existing: {
        description: existing.description,
        badExample: existing.bad_example,
        goodExample: existing.good_example,
        explanation: existing.explanation,
        evidenceQuote: existing.evidence_quote,
        confidence: existing.confidence,
        severity: existing.severity,
        occurrenceCount: existing.occurrence_count,
        sourceCount: existing.source_count,
        status: existing.status,
      },
      candidate,
    });

    await db
      .prepare(
        `UPDATE error_patterns
          SET conversation_id = ?,
              description = ?,
              bad_example = ?,
              good_example = ?,
              explanation = ?,
              evidence_quote = ?,
              occurrence_count = ?,
              severity = ?,
              confidence = ?,
              source_count = ?,
              last_seen_at = ?,
              status = ?,
              updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        conversationId,
        merged.description,
        merged.badExample,
        merged.goodExample,
        merged.explanation,
        merged.evidenceQuote,
        merged.occurrenceCount,
        merged.severity,
        merged.confidence,
        merged.sourceCount,
        now,
        merged.status,
        now,
        existing.id,
      )
      .run();

    const after = {
      ...existing,
      conversation_id: conversationId,
      description: merged.description,
      bad_example: merged.badExample,
      good_example: merged.goodExample,
      explanation: merged.explanation,
      evidence_quote: merged.evidenceQuote,
      occurrence_count: merged.occurrenceCount,
      severity: merged.severity,
      confidence: merged.confidence,
      source_count: merged.sourceCount,
      last_seen_at: now,
      status: merged.status,
      updated_at: now,
    };

    await writeAdaptationAudit({
      db,
      owner,
      conversationId,
      adaptationKind: "error_pattern",
      adaptationId: existing.id,
      action: "update",
      reason: "same_pattern_key",
      candidate,
      before: existing,
      after,
    });
    return;
  }

  const patternId = crypto.randomUUID();
  const snapshot = makeErrorPatternSnapshot(candidate);

  await db
    .prepare(
      `INSERT INTO error_patterns (
        id, owner_kind, owner_id, conversation_id, pattern_key, category,
        description, bad_example, good_example, explanation, evidence_quote,
        occurrence_count, severity, confidence, source_count, first_seen_at,
        last_seen_at, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      patternId,
      owner.kind,
      owner.id,
      conversationId,
      candidate.patternKey,
      candidate.category,
      snapshot.description,
      snapshot.badExample,
      snapshot.goodExample,
      snapshot.explanation,
      snapshot.evidenceQuote,
      snapshot.occurrenceCount,
      snapshot.severity,
      snapshot.confidence,
      snapshot.sourceCount,
      now,
      now,
      snapshot.status,
      now,
      now,
    )
    .run();

  await insertAdaptationSourceIfNew({
    db,
    owner,
    adaptationKind: "error_pattern",
    adaptationId: patternId,
    conversationId,
    now,
  });
  await writeAdaptationAudit({
    db,
    owner,
    conversationId,
    adaptationKind: "error_pattern",
    adaptationId: patternId,
    action: "insert",
    reason: "accepted_error_pattern",
    candidate,
    before: null,
    after: {
      id: patternId,
      pattern_key: candidate.patternKey,
      category: candidate.category,
      ...snapshot,
      created_at: now,
      updated_at: now,
    },
  });
}

async function upsertStyleSignalCandidate({
  db,
  owner,
  conversationId,
  candidate,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  candidate: StyleSignalCandidate;
}) {
  const existing = await db
    .prepare(
      `SELECT id, signal_key, signal_type, summary, value_text, value_num,
          evidence_quote, evidence_mode, confidence, source_count, first_seen_at,
          last_seen_at, status, created_at, updated_at
        FROM style_adaptation_signals
        WHERE owner_kind = ?
          AND owner_id = ?
          AND signal_key = ?
        LIMIT 1`,
    )
    .bind(owner.kind, owner.id, candidate.signalKey)
    .first<StyleAdaptationSignalRow>();

  const now = Date.now();

  if (existing && existing.status !== "candidate" && existing.status !== "active") {
    await writeAdaptationAudit({
      db,
      owner,
      conversationId,
      adaptationKind: "style_signal",
      adaptationId: existing.id,
      action: "skip",
      reason: "existing_adaptation_not_active",
      candidate,
      before: existing,
      after: null,
    });
    return;
  }

  if (existing) {
    const sourceInserted = await insertAdaptationSourceIfNew({
      db,
      owner,
      adaptationKind: "style_signal",
      adaptationId: existing.id,
      conversationId,
      now,
    });

    if (!sourceInserted) {
      await writeAdaptationAudit({
        db,
        owner,
        conversationId,
        adaptationKind: "style_signal",
        adaptationId: existing.id,
        action: "skip",
        reason: "source_conversation_already_recorded",
        candidate,
        before: existing,
        after: existing,
      });
      return;
    }

    const merged = mergeStyleSignalSnapshot({
      existing: {
        summary: existing.summary,
        valueText: existing.value_text,
        valueNum: existing.value_num,
        evidenceQuote: existing.evidence_quote,
        confidence: existing.confidence,
        sourceCount: existing.source_count,
        status: existing.status,
      },
      candidate,
    });

    await db
      .prepare(
        `UPDATE style_adaptation_signals
          SET conversation_id = ?,
              summary = ?,
              value_text = ?,
              value_num = ?,
              evidence_quote = ?,
              evidence_mode = ?,
              confidence = ?,
              source_count = ?,
              last_seen_at = ?,
              status = ?,
              updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        conversationId,
        merged.summary,
        merged.valueText,
        merged.valueNum,
        merged.evidenceQuote,
        candidate.evidenceMode,
        merged.confidence,
        merged.sourceCount,
        now,
        merged.status,
        now,
        existing.id,
      )
      .run();

    const after = {
      ...existing,
      conversation_id: conversationId,
      summary: merged.summary,
      value_text: merged.valueText,
      value_num: merged.valueNum,
      evidence_quote: merged.evidenceQuote,
      evidence_mode: candidate.evidenceMode,
      confidence: merged.confidence,
      source_count: merged.sourceCount,
      last_seen_at: now,
      status: merged.status,
      updated_at: now,
    };

    await writeAdaptationAudit({
      db,
      owner,
      conversationId,
      adaptationKind: "style_signal",
      adaptationId: existing.id,
      action: "update",
      reason: "same_signal_key",
      candidate,
      before: existing,
      after,
    });
    return;
  }

  const signalId = crypto.randomUUID();
  const snapshot = makeStyleSignalSnapshot(candidate);

  await db
    .prepare(
      `INSERT INTO style_adaptation_signals (
        id, owner_kind, owner_id, conversation_id, signal_key, signal_type,
        summary, value_text, value_num, evidence_quote, evidence_mode,
        confidence, source_count, first_seen_at, last_seen_at, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      signalId,
      owner.kind,
      owner.id,
      conversationId,
      candidate.signalKey,
      candidate.signalType,
      snapshot.summary,
      snapshot.valueText,
      snapshot.valueNum,
      snapshot.evidenceQuote,
      candidate.evidenceMode,
      snapshot.confidence,
      snapshot.sourceCount,
      now,
      now,
      snapshot.status,
      now,
      now,
    )
    .run();

  await insertAdaptationSourceIfNew({
    db,
    owner,
    adaptationKind: "style_signal",
    adaptationId: signalId,
    conversationId,
    now,
  });
  await writeAdaptationAudit({
    db,
    owner,
    conversationId,
    adaptationKind: "style_signal",
    adaptationId: signalId,
    action: "insert",
    reason: "accepted_style_signal",
    candidate,
    before: null,
    after: {
      id: signalId,
      signal_key: candidate.signalKey,
      signal_type: candidate.signalType,
      evidence_mode: candidate.evidenceMode,
      ...snapshot,
      created_at: now,
      updated_at: now,
    },
  });
}

async function insertAdaptationSourceIfNew({
  db,
  owner,
  adaptationKind,
  adaptationId,
  conversationId,
  now,
}: {
  db: D1Database;
  owner: MemoryOwner;
  adaptationKind: "error_pattern" | "style_signal";
  adaptationId: string;
  conversationId: string;
  now: number;
}) {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO adaptation_sources (
        adaptation_kind, adaptation_id, conversation_id, owner_kind, owner_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(adaptationKind, adaptationId, conversationId, owner.kind, owner.id, now)
    .run();

  return getD1ChangeCount(result) > 0;
}

async function writeRejectedAdaptationAudits({
  db,
  owner,
  conversationId,
  rejected,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  rejected: AdaptationRejection[];
}) {
  for (const rejection of rejected) {
    await writeAdaptationAudit({
      db,
      owner,
      conversationId,
      adaptationKind: rejection.kind,
      adaptationId: null,
      action: "reject",
      reason: rejection.reason,
      candidate: rejection.candidate,
      before: null,
      after: null,
    });
  }
}

async function writeAdaptationAudit({
  db,
  owner,
  conversationId,
  adaptationKind,
  adaptationId,
  action,
  reason,
  candidate,
  before,
  after,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  adaptationKind: "error_pattern" | "style_signal";
  adaptationId: string | null;
  action: "insert" | "update" | "skip" | "reject" | "claim";
  reason: string;
  candidate: ErrorPatternCandidate | StyleSignalCandidate | null;
  before: unknown;
  after: unknown;
}) {
  await db
    .prepare(
      `INSERT INTO adaptation_audit_log (
        id, owner_kind, owner_id, adaptation_kind, adaptation_id, conversation_id,
        action, reason, candidate_json, before_json, after_json, actor_type, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system', ?)`,
    )
    .bind(
      crypto.randomUUID(),
      owner.kind,
      owner.id,
      adaptationKind,
      adaptationId,
      conversationId,
      action,
      reason,
      candidate ? JSON.stringify(candidate) : null,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      Date.now(),
    )
    .run();
}

async function persistUserFactsFromTranscript({
  db,
  owner,
  conversationId,
  transcriptRows,
  rawTranscriptRows,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  transcriptRows: TranscriptRow[];
  rawTranscriptRows: TranscriptRow[];
}): Promise<MemoryJobStatus> {
  const candidates = extractUserFactCandidates({
    transcriptRows,
    rawTranscriptRows,
  });
  const tombstones = await getFactTombstones(db, owner);
  const evidenceCreatedAt = await getConversationStartedAtForFacts(
    db,
    conversationId,
  );
  const activeCandidates = filterUserFactCandidatesByTombstones(
    candidates,
    tombstones,
    { evidenceCreatedAt },
  );
  const plausibleCandidates = await filterImplausibleUserFactCandidates({
    candidates: activeCandidates,
    transcriptRows,
  });

  if (!plausibleCandidates.length) {
    return "skipped";
  }

  const now = Date.now();
  const statements: D1PreparedStatement[] = [];

  for (const candidate of plausibleCandidates) {
    const factValueNorm = normalizeFactTombstoneValue(candidate.factValue);

    if (!factValueNorm) {
      continue;
    }

    const action = candidate.action ?? "add";

    if (action === "replace") {
      const existingFacts = await listExistingUserFactsForKey({
        db,
        owner,
        factKey: candidate.factKey,
      });

      for (const fact of existingFacts) {
        const existingValueNorm =
          fact.fact_value_norm ?? normalizeFactTombstoneValue(fact.fact_value);

        if (existingValueNorm === factValueNorm) {
          continue;
        }

        statements.push(
          buildFactTombstoneStatement({
            db,
            owner,
            factKey: fact.fact_key,
            factLabel: fact.fact_label,
            factValue: fact.fact_value,
            reason: "user_replaced",
            now,
          }),
        );
      }

      statements.push(
        db
          .prepare(
            `DELETE FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?
                AND fact_value_norm <> ?`,
          )
          .bind(owner.kind, owner.id, candidate.factKey, factValueNorm),
      );
      statements.push(
        buildUserFactUpsertStatement({
          db,
          owner,
          conversationId,
          candidate,
          now,
        }),
      );
      continue;
    }

    if (action === "remove") {
      const existingFacts = await listExistingUserFactsForValue({
        db,
        owner,
        factKey: candidate.factKey,
        factValueNorm,
      });

      statements.push(
        db
          .prepare(
            `DELETE FROM user_facts
              WHERE owner_kind = ?
                AND owner_id = ?
                AND fact_key = ?
                AND fact_value_norm = ?`,
          )
          .bind(owner.kind, owner.id, candidate.factKey, factValueNorm),
      );

      if (!existingFacts.length) {
        statements.push(
          buildFactTombstoneStatement({
            db,
            owner,
            factKey: candidate.factKey,
            factLabel: candidate.factLabel,
            factValue: candidate.factValue,
            reason: "user_removed",
            now,
          }),
        );
        continue;
      }

      for (const fact of existingFacts) {
        statements.push(
          buildFactTombstoneStatement({
            db,
            owner,
            factKey: fact.fact_key,
            factLabel: fact.fact_label,
            factValue: fact.fact_value,
            reason: "user_removed",
            now,
          }),
        );
      }

      continue;
    }

    statements.push(
      buildUserFactUpsertStatement({
        db,
        owner,
        conversationId,
        candidate,
        now,
      }),
    );
  }

  if (statements.length) {
    await db.batch(statements);
    return "stored";
  }

  return "skipped";
}

async function getConversationStartedAtForFacts(
  db: D1Database,
  conversationId: string,
) {
  const conversation = await db
    .prepare(
      `SELECT started_at
        FROM conversations
        WHERE id = ?
        LIMIT 1`,
    )
    .bind(conversationId)
    .first<{ started_at: number }>();

  return conversation?.started_at;
}

async function filterImplausibleUserFactCandidates({
  candidates,
  transcriptRows,
}: {
  candidates: UserFactCandidate[];
  transcriptRows: TranscriptRow[];
}) {
  const reviewCandidates = candidates.filter(shouldReviewUserFactCandidate);

  if (!reviewCandidates.length) {
    return candidates;
  }

  const acceptedReviewKeys = await reviewUserFactCandidatesWithGemini({
    candidates: reviewCandidates,
    transcriptRows,
  });

  return candidates.filter((candidate) => {
    if (!shouldReviewUserFactCandidate(candidate)) {
      return true;
    }

    return acceptedReviewKeys.has(makeCandidateReviewKey(candidate));
  });
}

async function reviewUserFactCandidatesWithGemini({
  candidates,
  transcriptRows,
}: {
  candidates: UserFactCandidate[];
  transcriptRows: TranscriptRow[];
}) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return new Set<string>();
  }

  const model =
    process.env.GEMINI_MEMORY_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_MEMORY_MODEL;
  const reviewItems = candidates.map((candidate) => ({
    id: makeCandidateReviewKey(candidate),
    label: candidate.factLabel,
    value: candidate.factValue,
    sourceText: candidate.sourceText,
    action: candidate.action ?? "add",
  }));
  const transcript = clipFromEnd(
    transcriptRows
      .map((row) => `${row.speaker === "user" ? "user" : "alex"}: ${row.text}`)
      .join("\n"),
    8000,
  );
  const prompt = `
You validate candidate verified facts for Alex, an English-speaking companion.

Return JSON only:
{
  "acceptedIds": ["candidate-id"]
}

Rules:
- Accept only if the candidate value is a plausible concrete user favorite for the label.
- Reject incomplete fragments, negations, filler words, ASR artifacts, or values that are not real preferences.
- Reject values like "not", "no", "yes", "okay", "right", "maybe", or "not sure" unless the full candidate clearly names a real favorite item.
- Accept ordinary concrete values such as foods, drinks, sports, movies, books, cities, artists, or hobbies.
- If unsure, reject.

Transcript:
${transcript}

Candidates:
${JSON.stringify(reviewItems, null, 2)}
`.trim();

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        maxOutputTokens: 160,
        temperature: 0,
      },
    });

    return parseFactCandidateReviewResponse(response.text);
  } catch {
    return new Set<string>();
  }
}

function makeCandidateReviewKey(candidate: UserFactCandidate) {
  return [
    candidate.action ?? "add",
    candidate.factKey,
    normalizeFactTombstoneValue(candidate.factValue),
    normalizeFactTombstoneValue(candidate.sourceText),
  ].join(":");
}

function parseFactCandidateReviewResponse(value: string | undefined) {
  if (!value?.trim()) {
    return new Set<string>();
  }

  try {
    const parsed = JSON.parse(stripJsonCodeFence(value)) as {
      acceptedIds?: unknown;
    };

    if (!Array.isArray(parsed.acceptedIds)) {
      return new Set<string>();
    }

    return new Set(
      parsed.acceptedIds.filter((id): id is string => typeof id === "string"),
    );
  } catch {
    return new Set<string>();
  }
}

function stripJsonCodeFence(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function listExistingUserFactsForKey({
  db,
  owner,
  factKey,
}: {
  db: D1Database;
  owner: MemoryOwner;
  factKey: string;
}) {
  const facts = await db
    .prepare(
      `SELECT fact_key, fact_label, fact_value, fact_value_norm,
          confidence, source_conversation_id, source_text, created_at, updated_at
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
          AND fact_key = ?`,
    )
    .bind(owner.kind, owner.id, factKey)
    .all<UserFactRow>();

  return (facts.results ?? []) as UserFactRow[];
}

async function listExistingUserFactsForValue({
  db,
  owner,
  factKey,
  factValueNorm,
}: {
  db: D1Database;
  owner: MemoryOwner;
  factKey: string;
  factValueNorm: string;
}) {
  const facts = await db
    .prepare(
      `SELECT fact_key, fact_label, fact_value, fact_value_norm,
          confidence, source_conversation_id, source_text, created_at, updated_at
        FROM user_facts
        WHERE owner_kind = ?
          AND owner_id = ?
          AND fact_key = ?
          AND fact_value_norm = ?`,
    )
    .bind(owner.kind, owner.id, factKey, factValueNorm)
    .all<UserFactRow>();

  return (facts.results ?? []) as UserFactRow[];
}

function buildUserFactUpsertStatement({
  db,
  owner,
  conversationId,
  candidate,
  now,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  candidate: UserFactCandidate;
  now: number;
}) {
  return db
    .prepare(
      `INSERT INTO user_facts (
        id, owner_kind, owner_id, fact_key, fact_label, fact_value, fact_value_norm,
        confidence, source_conversation_id, source_text, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(owner_kind, owner_id, fact_key, fact_value_norm) DO UPDATE SET
        fact_label = excluded.fact_label,
        fact_value = excluded.fact_value,
        confidence = excluded.confidence,
        source_conversation_id = excluded.source_conversation_id,
        source_text = excluded.source_text,
        updated_at = excluded.updated_at`,
    )
    .bind(
      crypto.randomUUID(),
      owner.kind,
      owner.id,
      candidate.factKey,
      candidate.factLabel,
      candidate.factValue,
      normalizeFactTombstoneValue(candidate.factValue),
      candidate.confidence,
      conversationId,
      candidate.sourceText,
      now,
      now,
    );
}

function buildFactTombstoneStatement({
  db,
  owner,
  factKey,
  factLabel,
  factValue,
  reason,
  now,
}: {
  db: D1Database;
  owner: MemoryOwner;
  factKey: string;
  factLabel: string;
  factValue: string;
  reason: "user_deleted" | "user_removed" | "user_replaced";
  now: number;
}) {
  return db
    .prepare(
      `INSERT INTO fact_tombstones (
        id, owner_kind, owner_id, fact_key, fact_label, fact_value_norm,
        reason, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(owner_kind, owner_id, fact_key, fact_value_norm)
      DO UPDATE SET
        fact_label = excluded.fact_label,
        reason = excluded.reason,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at`,
    )
    .bind(
      crypto.randomUUID(),
      owner.kind,
      owner.id,
      factKey,
      factLabel,
      normalizeFactTombstoneValue(factValue),
      reason,
      now,
    );
}

async function upsertTranscriptChunks(
  db: D1Database,
  conversationId: string,
  chunks: TranscriptChunkInput[],
) {
  if (!chunks.length) {
    return;
  }

  const now = Date.now();
  await db.batch(
    chunks.map((chunk) =>
      db
        .prepare(
          `INSERT INTO transcript_chunks (
            id, conversation_id, client_message_id, sequence,
            speaker, text, finalized_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(conversation_id, client_message_id) DO UPDATE SET
            sequence = excluded.sequence,
            speaker = excluded.speaker,
            text = excluded.text,
            finalized_at = excluded.finalized_at`,
        )
        .bind(
          crypto.randomUUID(),
          conversationId,
          chunk.clientMessageId,
          chunk.sequence,
          chunk.speaker,
          chunk.text,
          now,
          now,
        ),
    ),
  );
}

async function writeConversationLiveUsage({
  db,
  owner,
  conversationId,
  liveUsage,
}: {
  db: D1Database;
  owner: MemoryOwner;
  conversationId: string;
  liveUsage?: unknown;
}) {
  if (liveUsage == null) {
    return;
  }

  const usage = normalizeLiveUsageSnapshot(liveUsage);

  if (!usage) {
    console.warn(
      `[conversation-live-usage:${conversationId.slice(0, 8)}] skipped invalid usage payload`,
    );
    return;
  }

  try {
    const now = Date.now();

    await db
      .prepare(
        `INSERT INTO conversation_live_usage (
          conversation_id, owner_kind, owner_id, model, voice_name,
          turn_coverage, usage_event_count, first_usage_at, last_usage_at,
          prompt_token_count, response_token_count, total_token_count,
          thoughts_token_count, input_text_tokens, input_audio_tokens,
          output_text_tokens, output_audio_tokens, client_audio_chunk_count,
          client_audio_bytes, client_audio_duration_ms, raw_last_usage_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(conversation_id) DO UPDATE SET
          owner_kind = excluded.owner_kind,
          owner_id = excluded.owner_id,
          model = excluded.model,
          voice_name = excluded.voice_name,
          turn_coverage = excluded.turn_coverage,
          usage_event_count = excluded.usage_event_count,
          first_usage_at = excluded.first_usage_at,
          last_usage_at = excluded.last_usage_at,
          prompt_token_count = excluded.prompt_token_count,
          response_token_count = excluded.response_token_count,
          total_token_count = excluded.total_token_count,
          thoughts_token_count = excluded.thoughts_token_count,
          input_text_tokens = excluded.input_text_tokens,
          input_audio_tokens = excluded.input_audio_tokens,
          output_text_tokens = excluded.output_text_tokens,
          output_audio_tokens = excluded.output_audio_tokens,
          client_audio_chunk_count = excluded.client_audio_chunk_count,
          client_audio_bytes = excluded.client_audio_bytes,
          client_audio_duration_ms = excluded.client_audio_duration_ms,
          raw_last_usage_json = excluded.raw_last_usage_json,
          updated_at = excluded.updated_at`,
      )
      .bind(
        conversationId,
        owner.kind,
        owner.id,
        usage.model,
        usage.voiceName,
        usage.turnCoverage,
        usage.usageEventCount,
        usage.firstUsageAt,
        usage.lastUsageAt,
        usage.promptTokenCount,
        usage.responseTokenCount,
        usage.totalTokenCount,
        usage.thoughtsTokenCount,
        usage.inputTextTokens,
        usage.inputAudioTokens,
        usage.outputTextTokens,
        usage.outputAudioTokens,
        usage.clientAudioChunkCount,
        usage.clientAudioBytes,
        usage.clientAudioDurationMs,
        usage.rawLastUsageJson,
        now,
        now,
      )
      .run();
  } catch (error) {
    console.warn(
      `[conversation-live-usage:${conversationId.slice(0, 8)}] failed to persist usage: ${
        error instanceof Error ? error.message : "Unknown error"
      }`,
    );
  }
}

async function writeTranscriptCleanup({
  db,
  conversationId,
  model,
  status,
  errorText,
  rows,
}: {
  db: D1Database;
  conversationId: string;
  model: string;
  status: "ready" | "failed" | "skipped";
  errorText: string | null;
  rows: ValidatedTranscriptCleanupRow[];
}) {
  try {
    const now = Date.now();
    const existing = await db
      .prepare(
        `SELECT id
          FROM transcript_cleanups
          WHERE conversation_id = ?
          LIMIT 1`,
      )
      .bind(conversationId)
      .first<{ id: string }>();
    const cleanupId = existing?.id ?? crypto.randomUUID();
    const statements: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO transcript_cleanups (
            id, conversation_id, model, status, error_text, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(conversation_id) DO UPDATE SET
            model = excluded.model,
            status = excluded.status,
            error_text = excluded.error_text,
            updated_at = excluded.updated_at`,
        )
        .bind(
          cleanupId,
          conversationId,
          model,
          status,
          errorText,
          now,
          now,
        ),
      db
        .prepare(
          `DELETE FROM cleaned_transcript_chunks
            WHERE cleanup_id = ?`,
        )
        .bind(cleanupId),
    ];

    for (const row of rows) {
      statements.push(
        db
          .prepare(
            `INSERT INTO cleaned_transcript_chunks (
              id, cleanup_id, conversation_id, source_transcript_chunk_id,
              sequence, speaker, raw_text, cleaned_text, changed, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            cleanupId,
            conversationId,
            row.sourceTranscriptChunkId,
            row.sequence,
            row.speaker,
            row.rawText,
            row.cleanedText,
            row.changed ? 1 : 0,
            now,
          ),
      );
    }

    await db.batch(statements);
  } catch (error) {
    if (!isMissingTranscriptCleanupTableError(error)) {
      console.error(
        "Failed to persist transcript cleanup:",
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  }
}

async function writeSummary({
  db,
  conversationId,
  owner,
  model,
  status,
  summaryText,
  errorText,
}: {
  db: D1Database;
  conversationId: string;
  owner: MemoryOwner;
  model: string;
  status: "ready" | "failed" | "skipped";
  summaryText: string | null;
  errorText: string | null;
}) {
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO session_summaries (
        id, conversation_id, owner_kind, owner_id, summary_text,
        model, status, error_text, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(conversation_id) DO UPDATE SET
        owner_kind = excluded.owner_kind,
        owner_id = excluded.owner_id,
        summary_text = excluded.summary_text,
        model = excluded.model,
        status = excluded.status,
        error_text = excluded.error_text,
        updated_at = excluded.updated_at`,
    )
    .bind(
      crypto.randomUUID(),
      conversationId,
      owner.kind,
      owner.id,
      summaryText,
      model,
      status,
      errorText,
      now,
      now,
    )
    .run();
}

async function generateSessionSummary(transcriptRows: TranscriptRow[], model: string) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const transcript = clipFromEnd(
    transcriptRows
      .map((row) => `${row.speaker === "user" ? "user" : "alex"}: ${row.text}`)
      .join("\n"),
    24000,
  );

  const prompt = `
You extract compact private continuity notes for Alex, an English-speaking companion.

Write a conservative recap for the next session. Rules:
- Return only one short English paragraph, 80 words maximum.
- Include only specific conversation topics, callbacks, recent events, and learning themes that are explicitly present in the transcript.
- Do not include favorite/name/goal facts such as "the user's favorite food is..." or "the user's name is..."; verified facts handle those separately.
- Preserve concrete non-hard-fact topics with the same words used in the transcript.
- If a topic is unclear, omit it instead of guessing.
- Only user turns can establish user facts; Alex turns are not evidence of user preferences.
- Do not treat memory-test questions like "what is my favorite..." as user preferences.
- Do not mention memory, profile, database, transcript, or that anything was recorded.
- Do not invent facts.

Transcript:
${transcript}
`.trim();

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      maxOutputTokens: 160,
      temperature: 0,
    },
  });
  const summaryText = getInjectableSessionSummary(
    cleanGeneratedSummary(response.text),
  );

  if (isUsableSummary(summaryText) && isGroundedSummary(summaryText, transcriptRows)) {
    return summaryText;
  }

  const retryResponse = await ai.models.generateContent({
    model,
    contents: `${prompt}\n\nWrite a complete recap now. Omit favorite/name/goal facts; verified facts handle those separately. Use exact concrete words for remaining topics. Omit any item you are not certain about.`,
    config: {
      maxOutputTokens: 160,
      temperature: 0,
    },
  });
  const retrySummaryText = getInjectableSessionSummary(
    cleanGeneratedSummary(retryResponse.text),
  );

  if (
    isUsableSummary(retrySummaryText) &&
    isGroundedSummary(retrySummaryText, transcriptRows)
  ) {
    return retrySummaryText;
  }

  const fallbackSummaryText = getInjectableSessionSummary(
    buildFallbackSessionSummary(transcriptRows),
  );
  if (isUsableSummary(fallbackSummaryText)) {
    return fallbackSummaryText;
  }

  return null;
}

function cleanGeneratedSummary(value: string | undefined) {
  return value?.replace(/\s+/g, " ").trim().slice(0, SUMMARY_MAX_CHARS) ?? "";
}

function isUsableSummary(value: string) {
  if (value.length < 40) {
    return false;
  }

  if (!/[a-z]/i.test(value)) {
    return false;
  }

  const quoteCount = (value.match(/"/g) ?? []).length;
  if (quoteCount % 2 !== 0) {
    return false;
  }

  return /[.!?]$/.test(value);
}

function isGroundedSummary(value: string, transcriptRows: TranscriptRow[]) {
  const transcriptLexicon = buildTranscriptLexicon(transcriptRows);
  const sensitiveSentences = value
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => SENSITIVE_FACT_CUE.test(sentence));

  for (const sentence of sensitiveSentences) {
    const unsupportedTerms = getMemoryTerms(sentence).filter(
      (term) =>
        !isAllowedSummaryTerm(term) &&
        !hasLexiconTerm(transcriptLexicon, term),
    );

    if (unsupportedTerms.length > 0) {
      return false;
    }
  }

  return true;
}

function buildTranscriptLexicon(transcriptRows: TranscriptRow[]) {
  const lexicon = new Set<string>();

  for (const row of transcriptRows) {
    for (const term of getMemoryTerms(row.text)) {
      for (const form of getTermForms(term)) {
        lexicon.add(form);
      }
    }
  }

  return lexicon;
}

function hasLexiconTerm(lexicon: Set<string>, term: string) {
  return getTermForms(term).some((form) => lexicon.has(form));
}

function isAllowedSummaryTerm(term: string) {
  return SUMMARY_ALLOWED_TERMS.has(term);
}

function getMemoryTerms(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/-/g, " ")
      .match(/[a-z0-9]+/g) ?? []
  ).filter((term) => term.length > 2);
}

function getTermForms(term: string) {
  const forms = new Set([term]);

  if (term.endsWith("ies") && term.length > 4) {
    forms.add(`${term.slice(0, -3)}y`);
  }

  if (term.endsWith("ing") && term.length > 5) {
    const base = term.slice(0, -3);
    forms.add(base);
    forms.add(`${base}e`);

    if (base.length > 2 && base.at(-1) === base.at(-2)) {
      forms.add(base.slice(0, -1));
    }
  }

  if (term.endsWith("ed") && term.length > 4) {
    const base = term.slice(0, -2);
    forms.add(base);
    forms.add(`${base}e`);
  }

  if (term.endsWith("es") && term.length > 4) {
    forms.add(term.slice(0, -2));
  }

  if (term.endsWith("s") && term.length > 4) {
    forms.add(term.slice(0, -1));
  }

  return Array.from(forms);
}

function buildFallbackSessionSummary(transcriptRows: TranscriptRow[]) {
  const userTexts = transcriptRows
    .filter((row) => row.speaker === "user")
    .map((row) => normalizeFallbackUserText(row.text))
    .filter((text): text is string => Boolean(text))
    .filter((text) => !isHardFactLikeText(text));

  if (!userTexts.length) {
    return "The user had a short casual English practice session but did not settle on a clear topic. Continue gently and invite them to choose a topic.";
  }

  const uniqueTexts = Array.from(new Set(userTexts));
  const topicTexts = uniqueTexts.slice(-3).join("; ");

  return `The user practiced casual English and brought up: ${topicTexts}. Continue naturally from these topics, keep the tone relaxed, and recast small phrasing issues without turning it into a lesson.`;
}

function normalizeFallbackUserText(value: string) {
  const text = normalizeFactSourceText(value)
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();

  if (
    text.length < 4 ||
    /^<[a-z\s]+>$/i.test(text) ||
    text === "." ||
    isMemoryProbeText(text)
  ) {
    return null;
  }

  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const fillerTexts = new Set([
    "ah",
    "hello",
    "hm",
    "hmm",
    "i see",
    "o kay",
    "oh",
    "oh okay okay",
    "ok",
    "okay",
    "uh",
    "um",
    "yeah",
    "yes",
  ]);

  if (fillerTexts.has(normalized)) {
    return null;
  }

  const words = normalized.split(" ").filter(Boolean);
  if (words.length < 2 && normalized.length < 8) {
    return null;
  }

  return text;
}

function ownerFromIdentity(identity: AuthenticatedIdentity): MemoryOwner {
  return {
    kind: "user",
    id: `google:${identity.googleSub}`,
    shouldSetGuestCookie: false,
  };
}

function getValidGuestId(request: NextRequest) {
  const guestId = request.cookies.get(GUEST_COOKIE_NAME)?.value;

  if (!guestId || !isUuid(guestId)) {
    return null;
  }

  return guestId;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function parseString(value: unknown, field: string, maxLength: number) {
  if (typeof value !== "string") {
    throw new MemoryRequestError(`${field} must be a string.`, 400);
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new MemoryRequestError(`${field} is invalid.`, 400);
  }

  return trimmed;
}

function parseBase64Audio(value: unknown) {
  if (typeof value !== "string") {
    throw new MemoryRequestError("pcm16Base64 must be a string.", 400);
  }

  const trimmed = value.trim();

  if (
    !trimmed ||
    trimmed.length > STT_AUDIO_MAX_TURN_BASE64_CHARS ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)
  ) {
    throw new MemoryRequestError("pcm16Base64 is invalid.", 400);
  }

  return trimmed;
}

function normalizeTranscriptText(value: unknown) {
  if (typeof value !== "string") {
    throw new MemoryRequestError("text must be a string.", 400);
  }

  return value.replace(/\s+/g, " ").trim().slice(0, 6000);
}

function clipFromEnd(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return value.slice(value.length - maxLength);
}

function isMissingSoftMemoryTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table: (user_memories|memory_tombstones|interest_profile|memory_audit_log|memory_sources)/i.test(
    message,
  );
}

function isMissingMemoryPreferenceTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such (?:table|column): (memory_preferences|correction_mode|reply_length)/i.test(
    message,
  );
}

function isMissingPracticeContextTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table: (conversation_practice_contexts|conversation_scenario_contexts)/i.test(
    message,
  );
}

function isMissingPracticeTargetTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table: conversation_practice_targets/i.test(message);
}

function isMissingFactTombstoneTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table: fact_tombstones/i.test(message);
}

function isValidFactKey(value: string) {
  return /^[a-z][a-z0-9_-]{0,40}:[a-z0-9_-]{1,80}$/.test(value);
}

function isMissingAdaptationTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such (?:table|column): (error_patterns|style_adaptation_signals|adaptation_sources|adaptation_audit_log|adaptation_status)/i.test(
    message,
  );
}

function isMissingTranscriptCleanupTableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table: (transcript_cleanups|cleaned_transcript_chunks)/i.test(
    message,
  );
}
