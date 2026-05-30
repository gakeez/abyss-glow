"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import { AccountBar } from "@/components/AccountBar";
import { ChatMessages } from "@/components/ChatMessages";
import {
  FeedbackReportModal,
  type FeedbackDetailedReview,
  type FeedbackShortReview,
  type FeedbackSuggestion,
  type FeedbackReportModalState,
} from "@/components/FeedbackReportModal";
import { JellyfishAvatar } from "@/components/JellyfishAvatar";
import { VoiceButton } from "@/components/VoiceButton";
import { startAudioCapture, type AudioCaptureSession } from "@/lib/audio-capture";
import { AudioPlayer } from "@/lib/audio-player";
import {
  CriticalFactWriteError,
  retryCriticalFactWrite,
  waitForCriticalFactWrites,
} from "@/lib/critical-hard-facts";
import {
  GeminiLiveClient,
  getDefaultLiveModel,
  type LiveError,
} from "@/lib/gemini-live";
import {
  buildNameEncouragementSignal,
  buildNicknameSuggestionSignal,
  buildReturningWelcomeStartSignal,
  buildTemporaryNicknameAcceptedSignal,
  buildWelcomeStartSignal,
  getDefaultWelcomeStyle,
  getStyleForVoicePreference,
  getVoiceNameForPreference,
  inferVoicePreference,
  isReturningScenarioContinuation,
  resolveOnboardingLanguageProfile,
  type OnboardingLanguageProfile,
  type ReturningWelcomeContext,
  type VoicePreference,
} from "@/lib/onboarding-flow";
import {
  buildRecastErrorPatternInstruction,
  buildReturningWelcomeInstruction,
  buildStyleAdaptationInstruction,
  buildSystemPrompt,
  buildTopicRecapInstruction,
  buildWelcomeOnboardingInstruction,
  getDefaultPromptParams,
  getVoiceName,
  type StyleVariant,
} from "@/lib/prompts";
import {
  buildScenarioPracticeInstruction,
  buildScenarioPracticeStartSignal,
  createScenarioPresetPracticeContext,
  getScenarioLabelZh,
  getScenarioPreset,
  parseScenarioPracticeContext,
  type ScenarioPresetId,
  type ScenarioPracticeContext,
} from "@/lib/practice-plan";
import { buildPracticeShortReview } from "@/lib/practice-short-review";
import {
  buildReportPracticeSeedInstruction,
  buildReportPracticeSeedStartSignal,
  buildReportPracticeSeedWelcomeText,
  clearReportPracticeSeed,
  readReportPracticeSeed,
  type ReportPracticeSeed,
} from "@/lib/report-practice-seed";
import {
  buildSoftMemoryInstruction,
  type SoftContinuityMemory,
} from "@/lib/memory-rules";
import type {
  PromptStyleAdaptationSignal,
  RecastErrorPattern,
} from "@/lib/adaptation-rules";
import { getInjectableSessionSummary } from "@/lib/memory-facts";
import {
  finalizeTranscriptMessages,
  normalizeFinalTranscriptText,
  normalizeTranscriptMessages,
  upsertTranscriptMessage as upsertTranscriptMessageEntry,
  type TranscriptMessage,
  type TranscriptSpeaker,
} from "@/lib/transcript-assembly";
import {
  cloneLiveUsageSnapshot,
  createLiveUsageSnapshot,
  recordClientAudioChunk,
  recordLiveUsageMetadata,
  type LiveUsageSnapshot,
} from "@/lib/live-usage";
import {
  createUserTurnVad,
  type UserTurnVadController,
  type UserTurnVadMetadata,
} from "@/lib/user-turn-vad";

type AppState =
  | "welcome"
  | "connecting"
  | "chatting"
  | "error";
type LoginPromptReason =
  | "time_limit"
  | "disconnect"
  | "manual_end"
  | "manual_sign_in";

type Message = TranscriptMessage;

type ResumeContext = {
  selectedStyle: StyleVariant;
  conversationId?: string;
  messages: Message[];
  practiceContext?: ScenarioPracticeContext;
  reason: LoginPromptReason;
  createdAt: number;
};

type TranscriptChunkPayload = {
  clientMessageId: string;
  sequence: number;
  speaker: "user" | "agent";
  text: string;
};

type SttAudioTurnPayload = {
  clientMessageId: string;
  sequence: number;
  liveText?: string;
  vadMetadata?: UserTurnVadMetadata;
  sampleRate: 16000;
  channelCount: 1;
  encoding: "LINEAR16";
  durationMs: number;
  pcm16Base64: string;
};

type SttAudioTurnDraft = {
  clientMessageId: string | null;
  sequence: number;
  liveText?: string;
  chunks: Uint8Array[];
  totalBytes: number;
  durationMs: number;
  leadingPrerollMs: number;
  vadMetadata?: UserTurnVadMetadata;
};

type RecentUnboundSttTurn = {
  draft: SttAudioTurnDraft;
  expiresAt: number;
};

type FeedbackReportPayload = {
  feedbackReport?: {
    status?: "pending" | "running" | "ready" | "failed" | "skipped";
    report?: {
      lineEdits?: FeedbackDetailedReview["lineEdits"];
      whatWorked?: string;
      whatWasRough?: string;
      suggestedImprovement?: string;
      nextPractice?: string;
      listeningFollowup?: string;
      suggestions?: FeedbackSuggestion[];
    } | null;
  };
  error?: string;
};

type VerifiedUserFact = {
  key: string;
  label: string;
  value: string;
  confidence: number;
  updatedAt: number;
};

type MemoryPracticeStyle = {
  correctionMode: "gentle" | "normal" | "direct";
  replyLength: "short" | "normal";
};

type FeedbackShortReviewSource = {
  practiceContext: ScenarioPracticeContext | null;
  transcriptText: string;
};

type OnboardingPhase =
  | "idle"
  | "asking_name"
  | "name_encouraged"
  | "nickname_suggested"
  | "asking_target_language"
  | "collecting_scenario"
  | "confirming_recent_scenario"
  | "active_practice";

type ScenarioIntentApiResponse = {
  error?: string;
  intent?: {
    reason?: string;
    scenarioId?: ScenarioPresetId;
    status?: "ready" | "needs_scenario" | "unknown";
    targetLanguageName?: string;
  };
};

type NameFactApiResponse = {
  conversationId?: string;
  error?: string;
  factKey?: "name";
  factValue?: string;
  reason?: "no_name_candidate";
  stored?: boolean;
};

const MARINE_SNOW_PARTICLES = [
  { id: "snow-1", left: "12%", size: 2, duration: "34s", delay: "0s" },
  { id: "snow-2", left: "24%", size: 3, duration: "48s", delay: "8s" },
  { id: "snow-3", left: "39%", size: 2.5, duration: "58s", delay: "14s" },
  { id: "snow-4", left: "58%", size: 4, duration: "40s", delay: "5s" },
  { id: "snow-5", left: "73%", size: 3, duration: "52s", delay: "20s" },
  { id: "snow-6", left: "87%", size: 2.5, duration: "44s", delay: "11s" },
];

const ANONYMOUS_TRIAL_MS = 120_000;
const NAME_ENCOURAGEMENT_DELAY_MS = 10_000;
const NICKNAME_SUGGESTION_DELAY_MS = 10_000;
const SCENARIO_INTENT_PARSE_DELAY_MS = 900;
const CRITICAL_FACT_WRITE_FLUSH_TIMEOUT_MS = 2200;
const CRITICAL_FACT_WRITE_RETRY_DELAYS_MS = [250, 650];
const PENDING_WELCOME_START_KEY = "abyss-glow-pending-welcome-start";
const RESUME_CONTEXT_KEY = "abyss-glow-resume-context";
const VOICE_STYLE_STORAGE_KEY = "abyss-glow-voice-style";
const VOICE_PREFERENCE_STORAGE_KEY = "abyss-glow-voice-preference";
const TRANSCRIPT_PERSIST_THROTTLE_MS = 1200;
const LATE_USER_TRANSCRIPT_GRACE_MS = 1600;
const POST_SESSION_STT_CAPTURE_ENABLED =
  process.env.NEXT_PUBLIC_POST_SESSION_STT_CAPTURE === "true";
const STT_AUDIO_SAMPLE_RATE = 16000;
const STT_AUDIO_CHANNEL_COUNT = 1;
const STT_AUDIO_BYTES_PER_MS = (STT_AUDIO_SAMPLE_RATE * STT_AUDIO_CHANNEL_COUNT * 2) / 1000;
const STT_AUDIO_MAX_TURN_MS = 55_000;
const STT_AUDIO_PREROLL_MS = 3000;
const STT_RECENT_UNBOUND_TURN_GRACE_MS = 4000;
const STT_UPLOAD_CHECK_INTERVAL_MS = 90_000;
const STT_UPLOAD_MAX_PENDING_AUDIO_MS = 60_000;
const STT_UPLOAD_MAX_PENDING_TURNS = 10;
const FEEDBACK_REPORT_MAX_POLLS = 150;
const FEEDBACK_REPORT_POLL_MS = 2000;

function isStyleVariantValue(value: unknown): value is StyleVariant {
  return value === "chill" || value === "witty" || value === "warm";
}

function isVoicePreferenceValue(value: unknown): value is VoicePreference {
  return (
    value === "gentle" ||
    value === "clear" ||
    value === "energetic" ||
    value === "easygoing"
  );
}

function readStoredVoiceStyle() {
  if (typeof window === "undefined") {
    return null;
  }

  const storedStyle = window.localStorage.getItem(VOICE_STYLE_STORAGE_KEY);
  return isStyleVariantValue(storedStyle) ? storedStyle : null;
}

function storeVoiceStyle(style: StyleVariant) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(VOICE_STYLE_STORAGE_KEY, style);
}

function readStoredVoicePreference() {
  if (typeof window === "undefined") {
    return null;
  }

  const storedPreference = window.localStorage.getItem(
    VOICE_PREFERENCE_STORAGE_KEY,
  );
  return isVoicePreferenceValue(storedPreference) ? storedPreference : null;
}

function storeVoicePreference(preference: VoicePreference) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(VOICE_PREFERENCE_STORAGE_KEY, preference);
}

function readBrowserOnboardingLanguageProfile() {
  if (typeof navigator === "undefined") {
    return resolveOnboardingLanguageProfile();
  }

  return resolveOnboardingLanguageProfile({
    language: navigator.language,
    languages: navigator.languages,
  });
}

function createMessageId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createTranscriptMessage(text: string, isUser: boolean): Message {
  return {
    id: createMessageId(),
    text,
    isUser,
    isStreaming: true,
  };
}

function getRecentStableMessages(messages: Message[]) {
  return messages
    .map((message) => ({
      ...message,
      text: normalizeFinalTranscriptText(message.text),
    }))
    .filter((message) => message.text)
    .slice(-8)
    .map((message) => ({
      ...message,
      isStreaming: false,
      isResumeContext: true,
    }));
}

function buildResumeInstruction(messages: Message[]) {
  if (!messages.length) {
    return "The user just signed in. Wait for the user's voice, then continue naturally. Do not mention login, accounts, or memory.";
  }

  const transcript = messages
    .map((message) => `${message.isUser ? "user" : "alex"}: ${message.text}`)
    .join("\n");

  return `The user just signed in after a short anonymous trial. Use this recent transcript as context after the user speaks again. Wait for the user's voice before responding. Do not mention login, accounts, or memory. Keep the same casual friend energy.\n\n${transcript}`;
}

function buildPreviousSummaryInstruction(
  previousSummary?: string,
  { allowOpeningContinuity = false }: { allowOpeningContinuity?: boolean } = {},
) {
  const cleanSummary = getInjectableSessionSummary(previousSummary);

  return buildTopicRecapInstruction(cleanSummary, { allowOpeningContinuity });
}

function buildVerifiedFactsInstruction(previousFacts: VerifiedUserFact[]) {
  const factLines = buildVerifiedFactLines(previousFacts);

  if (!factLines.length) {
    return `Verified facts about the user: none yet.

Rules for direct user fact questions:
- If the user asks about a favorite, name, goal, preference, or personal fact that is not listed as verified, the first sentence must say you do not have it clearly instead of guessing.
- Do not infer facts from topic recap, Alex's previous guesses, or conversational vibes.
- If the user gives or corrects a fact, accept the user's current words as true.`;
  }

  return `Verified facts about the user:
${factLines.join("\n")}

Rules for direct user fact questions:
- Answer only from verified facts.
- If a matching verified fact exists, answer directly and confidently in the first sentence, using the exact verified value or values as a plain statement.
- If multiple verified values exist for the same favorite, mention them as multiple things the user told you. Do not pick only one.
- Do not hedge verified facts with phrases like "I think", "isn't it", "wasn't it", "maybe", "let me think", or tag questions like "right?".
- If the requested fact is absent, the first sentence must say you do not have it clearly instead of guessing.
- If topic recap conflicts with verified facts, ignore the recap.
- If the user gives or corrects a fact, accept the user's current words as true.`;
}

function buildVerifiedFactLines(previousFacts: VerifiedUserFact[]) {
  const valuesByLabel = new Map<string, string[]>();

  for (const fact of previousFacts) {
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

  return Array.from(valuesByLabel.entries()).map(
    ([label, values]) => `- ${label}: ${values.join("; ")}`,
  );
}

function getVerifiedUserName(previousFacts: VerifiedUserFact[]) {
  return previousFacts.find((fact) => fact.label === "name")?.value.trim() ?? "";
}

function getVerifiedTargetLanguageName(previousFacts: VerifiedUserFact[]) {
  return (
    previousFacts.find(
      (fact) => fact.key === "target_language" || fact.label === "target language",
    )?.value.trim() ?? ""
  );
}

function isScenarioIntentPhase(phase: OnboardingPhase) {
  return (
    phase === "asking_target_language" ||
    phase === "collecting_scenario" ||
    phase === "confirming_recent_scenario"
  );
}

function buildPracticeStyleInstruction(practiceStyle?: MemoryPracticeStyle) {
  if (!practiceStyle) {
    return "";
  }

  const lines: string[] = [];

  if (practiceStyle.correctionMode === "gentle") {
    lines.push(
      "- The user set correction to gentle. Mostly use recasts and keep the call moving.",
    );
  } else if (practiceStyle.correctionMode === "direct") {
    lines.push(
      "- The user set correction to a little more direct. You may add a short phrasing note when it fits.",
    );
  }

  if (practiceStyle.replyLength === "short") {
    lines.push("- The user prefers shorter replies. Keep answers especially tight.");
  }

  if (!lines.length) {
    return "";
  }

  return [
    "User-set practice preference for this session:",
    ...lines,
    "- Keep it friend-like. Do not announce or explain this setting.",
  ].join("\n");
}

function hasExplicitPracticeStylePreference(practiceStyle?: MemoryPracticeStyle) {
  return (
    practiceStyle?.correctionMode === "gentle" ||
    practiceStyle?.correctionMode === "direct" ||
    practiceStyle?.replyLength === "short"
  );
}

function buildLiveSystemPrompt(
  style: StyleVariant,
  resumeMessages: Message[],
  practiceContext: ScenarioPracticeContext | null,
  welcomeProfile: OnboardingLanguageProfile | null,
  previousSummary?: string,
  previousFacts: VerifiedUserFact[] = [],
  previousSoftMemories: SoftContinuityMemory[] = [],
  previousRecastErrorPatterns: RecastErrorPattern[] = [],
  previousStyleAdaptationSignals: PromptStyleAdaptationSignal[] = [],
  previousPracticeStyle?: MemoryPracticeStyle,
  returningWelcomeContext?: ReturningWelcomeContext,
  reportPracticeSeed?: ReportPracticeSeed | null,
) {
  const promptParams = getDefaultPromptParams(style);
  const basePrompt = buildSystemPrompt(promptParams);
  const verifiedUserName = getVerifiedUserName(previousFacts);
  const hasReportPracticeSeed = Boolean(reportPracticeSeed);
  const sessionInstruction =
    resumeMessages.length > 0
      ? buildResumeInstruction(resumeMessages)
      : hasReportPracticeSeed
        ? "This is a voice-only session that starts from one user-chosen practice point. The client will send a short internal start signal after setup. Respond to that signal by opening the practice, then continue by listening to the user's voice."
      : welcomeProfile
        ? verifiedUserName
          ? "This is a voice-only returning-user welcome session. The client will send a short internal start signal after setup. Respond to that signal with the context-aware returning flow, then continue by listening to the user's voice."
          : "This is a voice-only first-time welcome session. The client will send a short internal start signal after setup. Respond to that signal with the welcome flow, then continue by listening to the user's voice."
      : practiceContext
        ? "This is a voice-only Live session. The client will send a short internal start signal after setup. Respond to that signal by opening the practice, then continue by listening to the user's voice."
        : "This is a voice-only Live session. Wait for the user's voice before responding. Do not open the call with a text-triggered greeting.";
  const welcomeOnboardingInstruction = welcomeProfile
    ? hasReportPracticeSeed
      ? ""
      : verifiedUserName
      ? buildReturningWelcomeInstruction(welcomeProfile, returningWelcomeContext)
      : buildWelcomeOnboardingInstruction(welcomeProfile)
    : "";
  const verifiedFactsInstruction = buildVerifiedFactsInstruction(previousFacts);
  const softMemoryInstruction = buildSoftMemoryInstruction(previousSoftMemories);
  const practiceStyleInstruction =
    buildPracticeStyleInstruction(previousPracticeStyle);
  const scenarioPracticeInstruction =
    buildScenarioPracticeInstruction(practiceContext);
  const reportPracticeSeedInstruction =
    buildReportPracticeSeedInstruction(reportPracticeSeed);
  const styleAdaptationInstruction = buildStyleAdaptationInstruction(
    hasExplicitPracticeStylePreference(previousPracticeStyle)
      ? []
      : previousStyleAdaptationSignals,
  );
  const recastErrorPatternInstruction = buildRecastErrorPatternInstruction(
    previousRecastErrorPatterns,
  );
  const previousSummaryInstruction = buildPreviousSummaryInstruction(
    previousSummary,
    {
      allowOpeningContinuity: Boolean(
        welcomeProfile && verifiedUserName && !hasReportPracticeSeed,
      ),
    },
  );

  return [
    basePrompt,
    welcomeOnboardingInstruction,
    practiceStyleInstruction,
    styleAdaptationInstruction,
    recastErrorPatternInstruction,
    scenarioPracticeInstruction,
    reportPracticeSeedInstruction,
    verifiedFactsInstruction,
    softMemoryInstruction,
    previousSummaryInstruction,
    sessionInstruction,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function buildTranscriptChunks(messages: Message[], includeStreaming = false) {
  return messages
    .map((message) => ({
      ...message,
      text: normalizeFinalTranscriptText(message.text),
    }))
    .filter((message) => {
      if (message.isResumeContext || !message.text) {
        return false;
      }

      return includeStreaming || !message.isStreaming;
    })
    .map<TranscriptChunkPayload>((message, index) => ({
      clientMessageId: message.id,
      sequence: index,
      speaker: message.isUser ? "user" : "agent",
      text: message.text,
    }));
}

function buildShortReviewTranscriptText(messages: Message[]) {
  return messages
    .filter((message) => message.isUser)
    .map((message) => normalizeFinalTranscriptText(message.text))
    .filter(Boolean)
    .join("\n");
}

function clonePcmBuffer(buffer: ArrayBuffer) {
  return new Uint8Array(buffer.slice(0));
}

function getAudioDurationMs(totalBytes: number) {
  return Math.round(totalBytes / STT_AUDIO_BYTES_PER_MS);
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function concatUint8Chunks(chunks: Uint8Array[], totalBytes: number) {
  const combined = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return combined.buffer;
}

function trimTrailingSttAudio(draft: SttAudioTurnDraft, trimMs = 0) {
  const trimBytes = Math.min(
    draft.totalBytes,
    Math.round(trimMs * STT_AUDIO_BYTES_PER_MS),
  );

  if (trimBytes <= 0) {
    return;
  }

  let remainingTrimBytes = trimBytes;

  while (remainingTrimBytes > 0 && draft.chunks.length > 0) {
    const lastChunk = draft.chunks[draft.chunks.length - 1];

    if (lastChunk.byteLength <= remainingTrimBytes) {
      draft.chunks.pop();
      draft.totalBytes -= lastChunk.byteLength;
      remainingTrimBytes -= lastChunk.byteLength;
      continue;
    }

    draft.chunks[draft.chunks.length - 1] = lastChunk.slice(
      0,
      lastChunk.byteLength - remainingTrimBytes,
    );
    draft.totalBytes -= remainingTrimBytes;
    remainingTrimBytes = 0;
  }

  draft.durationMs = getAudioDurationMs(draft.totalBytes);
}

function applySttVadMetadata(
  draft: SttAudioTurnDraft,
  metadata?: UserTurnVadMetadata | null,
) {
  if (!metadata) {
    return;
  }

  draft.vadMetadata = {
    ...metadata,
    leadingPrerollMs: draft.leadingPrerollMs,
  };
}

function buildFeedbackDetailedReview(
  report: NonNullable<
    NonNullable<FeedbackReportPayload["feedbackReport"]>["report"]
  >,
): FeedbackDetailedReview | null {
  const lineEdits = Array.isArray(report.lineEdits)
    ? report.lineEdits.slice(0, 3)
    : [];
  const whatWorked = cleanFeedbackText(report.whatWorked);
  const whatWasRough = cleanFeedbackText(report.whatWasRough);
  const suggestedImprovement = cleanFeedbackText(report.suggestedImprovement);
  const nextPractice = cleanFeedbackText(report.nextPractice);
  const listeningFollowup = cleanFeedbackText(report.listeningFollowup);

  if (
    !whatWorked &&
    !whatWasRough &&
    !suggestedImprovement &&
    !lineEdits.length &&
    !nextPractice &&
    !listeningFollowup
  ) {
    return null;
  }

  return {
    lineEdits,
    ...(whatWorked ? { whatWorked } : {}),
    ...(whatWasRough ? { whatWasRough } : {}),
    ...(suggestedImprovement ? { suggestedImprovement } : {}),
    ...(nextPractice ? { nextPractice } : {}),
    ...(listeningFollowup ? { listeningFollowup } : {}),
  };
}

function cleanFeedbackText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export default function Home() {
  const { data: session, status: authStatus } = useSession();
  const isSignedIn = authStatus === "authenticated";
  const [appState, setAppState] = useState<AppState>("welcome");
  const [messages, setMessages] = useState<Message[]>([]);
  const [statusText, setStatusText] = useState("the glow is waiting");
  const [errorDetail, setErrorDetail] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState<StyleVariant | null>(null);
  const [practiceContext, setPracticeContext] =
    useState<ScenarioPracticeContext | null>(null);
  const [onboardingLanguageProfile, setOnboardingLanguageProfile] =
    useState<OnboardingLanguageProfile>(() =>
      resolveOnboardingLanguageProfile(),
    );
  const [hasPendingWelcomeStart, setHasPendingWelcomeStart] = useState(false);
  const [showTemporaryNicknameOption, setShowTemporaryNicknameOption] =
    useState(false);
  const [loginPromptReason, setLoginPromptReason] =
    useState<LoginPromptReason | null>(null);
  const [trialConsumed, setTrialConsumed] = useState(false);
  const [trialRemainingMs, setTrialRemainingMs] = useState(ANONYMOUS_TRIAL_MS);
  const [isResumingAfterLogin, setIsResumingAfterLogin] = useState(false);
  const [feedbackReportState, setFeedbackReportState] =
    useState<FeedbackReportModalState | null>(null);
  const [isFeedbackReportModalOpen, setIsFeedbackReportModalOpen] =
    useState(false);
  const [reportPracticeSeed, setReportPracticeSeed] =
    useState<ReportPracticeSeed | null>(null);

  const clientRef = useRef<GeminiLiveClient | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  const captureRef = useRef<AudioCaptureSession | null>(null);
  const currentStyleRef = useRef<StyleVariant | null>(null);
  const practiceContextRef = useRef<ScenarioPracticeContext | null>(null);
  const reportPracticeSeedRef = useRef<ReportPracticeSeed | null>(null);
  const onboardingLanguageProfileRef = useRef(onboardingLanguageProfile);
  const onboardingPhaseRef = useRef<OnboardingPhase>("idle");
  const nameSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scenarioIntentParseTimerRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);
  const scenarioIntentRequestIdRef = useRef(0);
  const scenarioIntentInFlightRef = useRef(false);
  const queuedScenarioIntentRef = useRef<{
    phase: OnboardingPhase;
    text: string;
  } | null>(null);
  const targetLanguageNameRef = useRef<string | null>(null);
  const returningScenarioContextRef = useRef<ScenarioPracticeContext | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const trialTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trialIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const trialStartedAtRef = useRef<number | null>(null);
  const isSignedInRef = useRef(false);
  const trialConsumedRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const criticalFactWritesRef = useRef<Set<Promise<unknown>>>(new Set());
  const liveUsageRef = useRef<LiveUsageSnapshot | null>(null);
  const pendingEndPromiseRef = useRef<Promise<void> | null>(null);
  const feedbackReportRequestRef = useRef(0);
  const feedbackReportConversationIdRef = useRef<string | null>(null);
  const isEndingRef = useRef(false);
  const transcriptPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const agentResponseStartedRef = useRef(false);
  const lateUserTranscriptUntilRef = useRef(0);
  const forceNextUserTurnRef = useRef(false);
  const sttPrerollChunksRef = useRef<Uint8Array[]>([]);
  const sttPrerollBytesRef = useRef(0);
  const sttCurrentTurnRef = useRef<SttAudioTurnDraft | null>(null);
  const sttRecentUnboundTurnRef = useRef<RecentUnboundSttTurn | null>(null);
  const sttAudioTurnsRef = useRef<SttAudioTurnPayload[]>([]);
  const sttTurnSequenceRef = useRef(0);
  const sttBoundClientMessageIdsRef = useRef<Set<string>>(new Set());
  const sttUploadPromiseRef = useRef<Promise<boolean> | null>(null);
  const sttVadRef = useRef<UserTurnVadController | null>(null);

  if (!sttVadRef.current) {
    sttVadRef.current = createUserTurnVad({
      maxTurnMs: STT_AUDIO_MAX_TURN_MS - STT_AUDIO_PREROLL_MS - 500,
    });
  }

  const clearSttAudioBuffers = useCallback(() => {
    sttPrerollChunksRef.current = [];
    sttPrerollBytesRef.current = 0;
    sttCurrentTurnRef.current = null;
    sttRecentUnboundTurnRef.current = null;
    sttAudioTurnsRef.current = [];
    sttTurnSequenceRef.current = 0;
    sttBoundClientMessageIdsRef.current.clear();
    sttVadRef.current?.reset();
  }, []);

  const trimSttPreroll = useCallback(() => {
    const maxBytes = Math.round(STT_AUDIO_PREROLL_MS * STT_AUDIO_BYTES_PER_MS);

    while (
      sttPrerollBytesRef.current > maxBytes &&
      sttPrerollChunksRef.current.length > 0
    ) {
      const removed = sttPrerollChunksRef.current.shift();
      sttPrerollBytesRef.current -= removed?.byteLength ?? 0;
    }
  }, []);

  const startSttCurrentTurn = useCallback(
    (
      clientMessageId: string | null = null,
      liveText?: string,
      source: "vad" | "external" = "external",
    ) => {
      if (!POST_SESSION_STT_CAPTURE_ENABLED || sttCurrentTurnRef.current) {
        return sttCurrentTurnRef.current;
      }

      if (source === "external") {
        sttVadRef.current?.forceStart();
      }

      const draft: SttAudioTurnDraft = {
        clientMessageId,
        sequence: sttTurnSequenceRef.current,
        liveText,
        chunks: [...sttPrerollChunksRef.current],
        totalBytes: sttPrerollBytesRef.current,
        durationMs: getAudioDurationMs(sttPrerollBytesRef.current),
        leadingPrerollMs: getAudioDurationMs(sttPrerollBytesRef.current),
      };

      sttTurnSequenceRef.current += 1;
      sttPrerollChunksRef.current = [];
      sttPrerollBytesRef.current = 0;
      sttRecentUnboundTurnRef.current = null;
      sttCurrentTurnRef.current = draft;

      if (clientMessageId) {
        sttBoundClientMessageIdsRef.current.add(clientMessageId);
      }

      return draft;
    },
    [],
  );

  const getPendingSttAudioMs = useCallback(
    () =>
      sttAudioTurnsRef.current.reduce(
        (total, turn) => total + turn.durationMs,
        0,
      ),
    [],
  );

  const updateQueuedSttLiveText = useCallback(
    (clientMessageId: string, liveText?: string) => {
      const cleanLiveText = normalizeFinalTranscriptText(liveText ?? "");

      if (!cleanLiveText) {
        return;
      }

      for (const turn of sttAudioTurnsRef.current) {
        if (turn.clientMessageId === clientMessageId) {
          turn.liveText = cleanLiveText;
        }
      }
    },
    [],
  );

  const queueFinalizedSttTurn = useCallback((draft: SttAudioTurnDraft) => {
    if (
      !POST_SESSION_STT_CAPTURE_ENABLED ||
      !draft.clientMessageId ||
      draft.totalBytes <= 0
    ) {
      return false;
    }

    const durationMs = getAudioDurationMs(draft.totalBytes);

    if (durationMs <= 0 || durationMs > STT_AUDIO_MAX_TURN_MS) {
      return false;
    }

    sttBoundClientMessageIdsRef.current.add(draft.clientMessageId);
    sttAudioTurnsRef.current.push({
      clientMessageId: draft.clientMessageId,
      sequence: draft.sequence,
      liveText: normalizeFinalTranscriptText(draft.liveText ?? "") || undefined,
      sampleRate: STT_AUDIO_SAMPLE_RATE,
      channelCount: STT_AUDIO_CHANNEL_COUNT,
      encoding: "LINEAR16",
      durationMs,
      vadMetadata: draft.vadMetadata,
      pcm16Base64: arrayBufferToBase64(
        concatUint8Chunks(draft.chunks, draft.totalBytes),
      ),
    });

    return true;
  }, []);

  const finalizeSttCurrentTurn = useCallback(
    (
      reason:
        | "external_boundary"
        | "interrupted"
        | "manual_end" = "external_boundary",
    ) => {
      const draft = sttCurrentTurnRef.current;
      sttCurrentTurnRef.current = null;

      if (!POST_SESSION_STT_CAPTURE_ENABLED || !draft) {
        return false;
      }

      if (!draft.vadMetadata) {
        applySttVadMetadata(draft, sttVadRef.current?.finish(reason));
      } else {
        sttVadRef.current?.reset();
      }

      if (!draft.clientMessageId) {
        if (draft.totalBytes > 0) {
          sttRecentUnboundTurnRef.current = {
            draft,
            expiresAt: Date.now() + STT_RECENT_UNBOUND_TURN_GRACE_MS,
          };
        }

        return false;
      }

      return queueFinalizedSttTurn(draft);
    },
    [queueFinalizedSttTurn],
  );

  const shouldFlushSttAudioTurns = useCallback(
    () =>
      sttAudioTurnsRef.current.length >= STT_UPLOAD_MAX_PENDING_TURNS ||
      getPendingSttAudioMs() >= STT_UPLOAD_MAX_PENDING_AUDIO_MS,
    [getPendingSttAudioMs],
  );

  const flushSttAudioTurns = useCallback(
    async (force = false, finalizeActiveTurn = false) => {
      if (!POST_SESSION_STT_CAPTURE_ENABLED) {
        return true;
      }

      if (finalizeActiveTurn) {
        finalizeSttCurrentTurn();
      }

      const conversationId = conversationIdRef.current;

      if (!conversationId || !sttAudioTurnsRef.current.length) {
        return true;
      }

      if (!force && !shouldFlushSttAudioTurns()) {
        return false;
      }

      if (sttUploadPromiseRef.current) {
        await sttUploadPromiseRef.current;

        if (!sttAudioTurnsRef.current.length) {
          return true;
        }
      }

      const turnsToUpload = [...sttAudioTurnsRef.current];
      const uploadPromise = (async () => {
        try {
          const response = await fetch(
            `/api/conversations/${encodeURIComponent(conversationId)}/stt-turns`,
            {
              body: JSON.stringify({ sttAudioTurns: turnsToUpload }),
              headers: { "Content-Type": "application/json" },
              method: "POST",
            },
          );

          if (!response.ok) {
            const payload = (await response.json().catch(() => null)) as {
              error?: string;
            } | null;
            throw new Error(payload?.error ?? "Unable to upload STT turns.");
          }

          if (conversationIdRef.current === conversationId) {
            const uploadedClientMessageIds = new Set(
              turnsToUpload.map((turn) => turn.clientMessageId),
            );
            sttAudioTurnsRef.current = sttAudioTurnsRef.current.filter(
              (turn) => !uploadedClientMessageIds.has(turn.clientMessageId),
            );
          }

          return true;
        } catch (error) {
          console.error(
            "Failed to upload STT turns:",
            error instanceof Error ? error.message : "Unknown error",
          );
          return false;
        }
      })();

      sttUploadPromiseRef.current = uploadPromise;

      return uploadPromise.finally(() => {
        if (sttUploadPromiseRef.current === uploadPromise) {
          sttUploadPromiseRef.current = null;
        }
      });
    },
    [finalizeSttCurrentTurn, shouldFlushSttAudioTurns],
  );

  const flushSttAudioTurnsIfNeeded = useCallback(
    () => flushSttAudioTurns(false),
    [flushSttAudioTurns],
  );

  const bindSttAudioToUserMessage = useCallback(
    (clientMessageId: string, liveText?: string) => {
      if (!POST_SESSION_STT_CAPTURE_ENABLED) {
        return;
      }

      const cleanLiveText = normalizeFinalTranscriptText(liveText ?? "");
      updateQueuedSttLiveText(clientMessageId, cleanLiveText);

      const existing = sttCurrentTurnRef.current;

      if (existing) {
        if (!existing.clientMessageId) {
          existing.clientMessageId = clientMessageId;
          sttBoundClientMessageIdsRef.current.add(clientMessageId);
        }

        if (existing.clientMessageId === clientMessageId && cleanLiveText) {
          existing.liveText = cleanLiveText;
        }

        return;
      }

      const recentUnbound = sttRecentUnboundTurnRef.current;

      if (recentUnbound) {
        sttRecentUnboundTurnRef.current = null;

        if (recentUnbound.expiresAt >= Date.now()) {
          recentUnbound.draft.clientMessageId = clientMessageId;
          recentUnbound.draft.liveText =
            cleanLiveText || recentUnbound.draft.liveText;
          queueFinalizedSttTurn(recentUnbound.draft);
          void flushSttAudioTurnsIfNeeded();
          return;
        }
      }

      if (sttBoundClientMessageIdsRef.current.has(clientMessageId)) {
        return;
      }

      startSttCurrentTurn(clientMessageId, cleanLiveText || undefined);
    },
    [
      flushSttAudioTurnsIfNeeded,
      queueFinalizedSttTurn,
      startSttCurrentTurn,
      updateQueuedSttLiveText,
    ],
  );

  const captureSttAudioChunk = useCallback(
    (buffer: ArrayBuffer) => {
      if (!POST_SESSION_STT_CAPTURE_ENABLED) {
        return;
      }

      const chunk = clonePcmBuffer(buffer);
      const currentTurn = sttCurrentTurnRef.current;

      if (!currentTurn) {
        sttPrerollChunksRef.current.push(chunk);
        sttPrerollBytesRef.current += chunk.byteLength;
        trimSttPreroll();

        const vadResult = sttVadRef.current?.processFrame(buffer);
        if (vadResult?.action === "start") {
          startSttCurrentTurn(null, undefined, "vad");
        }

        return;
      }

      const vadResult = sttVadRef.current?.processFrame(buffer);

      currentTurn.chunks.push(chunk);
      currentTurn.totalBytes += chunk.byteLength;
      currentTurn.durationMs = getAudioDurationMs(currentTurn.totalBytes);

      if (
        vadResult?.action === "end" ||
        vadResult?.action === "force_end"
      ) {
        trimTrailingSttAudio(currentTurn, vadResult.trimTrailingAudioMs);
        applySttVadMetadata(currentTurn, vadResult.metadata);
        finalizeSttCurrentTurn(
          vadResult.action === "force_end" ? "manual_end" : "external_boundary",
        );
        void flushSttAudioTurnsIfNeeded();
      }
    },
    [
      finalizeSttCurrentTurn,
      flushSttAudioTurnsIfNeeded,
      startSttCurrentTurn,
      trimSttPreroll,
    ],
  );

  const consumeSttAudioTurns = useCallback(() => {
    finalizeSttCurrentTurn("manual_end");
    const turns = sttAudioTurnsRef.current;
    sttAudioTurnsRef.current = [];
    sttPrerollChunksRef.current = [];
    sttPrerollBytesRef.current = 0;
    sttRecentUnboundTurnRef.current = null;
    sttVadRef.current?.reset();
    return turns;
  }, [finalizeSttCurrentTurn]);

  const clearNameSilenceTimer = useCallback(() => {
    if (nameSilenceTimerRef.current) {
      clearTimeout(nameSilenceTimerRef.current);
      nameSilenceTimerRef.current = null;
    }
  }, []);

  const clearScenarioIntentParseTimer = useCallback(() => {
    if (scenarioIntentParseTimerRef.current) {
      clearTimeout(scenarioIntentParseTimerRef.current);
      scenarioIntentParseTimerRef.current = null;
    }
  }, []);

  const scheduleNameSilencePrompt = useCallback(() => {
    clearNameSilenceTimer();

    const phase = onboardingPhaseRef.current;
    const delay =
      phase === "asking_name"
        ? NAME_ENCOURAGEMENT_DELAY_MS
        : phase === "name_encouraged"
          ? NICKNAME_SUGGESTION_DELAY_MS
          : 0;

    if (!delay) {
      return;
    }

    nameSilenceTimerRef.current = setTimeout(() => {
      nameSilenceTimerRef.current = null;
      const client = clientRef.current;

      if (!client) {
        return;
      }

      const profile = onboardingLanguageProfileRef.current;

      if (onboardingPhaseRef.current === "asking_name") {
        onboardingPhaseRef.current = "name_encouraged";
        client.sendClientText(buildNameEncouragementSignal(profile));
        return;
      }

      if (onboardingPhaseRef.current === "name_encouraged") {
        onboardingPhaseRef.current = "nickname_suggested";
        setShowTemporaryNicknameOption(true);
        client.sendClientText(buildNicknameSuggestionSignal(profile));
      }
    }, delay);
  }, [clearNameSilenceTimer]);

  const resetSessionRefs = useCallback(async () => {
    clearNameSilenceTimer();
    clearScenarioIntentParseTimer();
    queuedScenarioIntentRef.current = null;
    scenarioIntentRequestIdRef.current += 1;
    scenarioIntentInFlightRef.current = false;
    targetLanguageNameRef.current = null;
    returningScenarioContextRef.current = null;

    if (transcriptPersistTimerRef.current) {
      clearTimeout(transcriptPersistTimerRef.current);
      transcriptPersistTimerRef.current = null;
    }

    if (trialTimerRef.current) {
      clearTimeout(trialTimerRef.current);
      trialTimerRef.current = null;
    }

    if (trialIntervalRef.current) {
      clearInterval(trialIntervalRef.current);
      trialIntervalRef.current = null;
    }

    agentResponseStartedRef.current = false;
    lateUserTranscriptUntilRef.current = 0;
    forceNextUserTurnRef.current = false;
    onboardingPhaseRef.current = "idle";
    liveUsageRef.current = null;
    clearSttAudioBuffers();
    setShowTemporaryNicknameOption(false);

    setTrialRemainingMs(ANONYMOUS_TRIAL_MS);

    captureRef.current?.stop();
    captureRef.current = null;

    clientRef.current?.disconnect();
    clientRef.current = null;

    if (playerRef.current) {
      playerRef.current.stop();
      await playerRef.current.dispose();
      playerRef.current = null;
    }
  }, [clearNameSilenceTimer, clearScenarioIntentParseTimer, clearSttAudioBuffers]);

  const clearCurrentReportPracticeSeed = useCallback(() => {
    reportPracticeSeedRef.current = null;
    setReportPracticeSeed(null);
    clearReportPracticeSeed();
  }, []);

  const consumeCurrentReportPracticeSeed = useCallback(() => {
    const currentSeed = reportPracticeSeedRef.current;

    if (currentSeed) {
      clearCurrentReportPracticeSeed();
    }

    return currentSeed;
  }, [clearCurrentReportPracticeSeed]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    setOnboardingLanguageProfile(readBrowserOnboardingLanguageProfile());
  }, []);

  useEffect(() => {
    const storedSeed = readReportPracticeSeed();

    reportPracticeSeedRef.current = storedSeed;
    setReportPracticeSeed(storedSeed);

    if (!storedSeed) {
      clearReportPracticeSeed();
    }
  }, []);

  useEffect(() => {
    onboardingLanguageProfileRef.current = onboardingLanguageProfile;
  }, [onboardingLanguageProfile]);

  useEffect(() => {
    isSignedInRef.current = isSignedIn;

    if (isSignedIn) {
      setTrialConsumed(false);
      setTrialRemainingMs(ANONYMOUS_TRIAL_MS);
    }
  }, [isSignedIn]);

  useEffect(() => {
    trialConsumedRef.current = trialConsumed;
  }, [trialConsumed]);

  useEffect(() => {
    const storedStyle = readStoredVoiceStyle();

    if (storedStyle) {
      setSelectedStyle(storedStyle);
    }
  }, []);

  useEffect(() => {
    if (!POST_SESSION_STT_CAPTURE_ENABLED) {
      return;
    }

    const interval = setInterval(() => {
      void flushSttAudioTurns(true);
    }, STT_UPLOAD_CHECK_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [flushSttAudioTurns]);

  const upsertTranscriptMessage = useCallback((text: string, isUser: boolean) => {
    const now = Date.now();
    const forceNewTurn = isUser && forceNextUserTurnRef.current;
    const mergeIntoPreviousUser =
      isUser &&
      !forceNewTurn &&
      agentResponseStartedRef.current &&
      now <= lateUserTranscriptUntilRef.current;

    if (isUser && !mergeIntoPreviousUser) {
      agentResponseStartedRef.current = false;
      lateUserTranscriptUntilRef.current = 0;
    }

    if (forceNewTurn) {
      forceNextUserTurnRef.current = false;
    }

    const next = upsertTranscriptMessageEntry(messagesRef.current, text, isUser, {
      createMessage: createTranscriptMessage,
      forceNewTurn,
      mergeIntoPreviousUser,
    });
    messagesRef.current = next;
    setMessages(next);
    return [...next].reverse().find((message) => message.isUser === isUser) ?? null;
  }, []);

  const finalizeTranscript = useCallback((target?: TranscriptSpeaker) => {
    const next = finalizeTranscriptMessages(messagesRef.current, target);
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const normalizeTranscriptHistory = useCallback(() => {
    const next = normalizeTranscriptMessages(messagesRef.current);
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const markAgentResponseStarted = useCallback(() => {
    if (agentResponseStartedRef.current) {
      return;
    }

    agentResponseStartedRef.current = true;
    lateUserTranscriptUntilRef.current =
      Date.now() + LATE_USER_TRANSCRIPT_GRACE_MS;
    finalizeSttCurrentTurn();
    void flushSttAudioTurnsIfNeeded();
    finalizeTranscript("user");
  }, [finalizeSttCurrentTurn, finalizeTranscript, flushSttAudioTurnsIfNeeded]);

  const persistTranscriptChunks = useCallback(async (includeStreaming = false) => {
    const conversationId = conversationIdRef.current;

    if (!conversationId) {
      return;
    }

    const chunks = buildTranscriptChunks(messagesRef.current, includeStreaming);

    if (!chunks.length) {
      return;
    }

    try {
      const response = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/transcript-chunks`,
        {
          body: JSON.stringify({ chunks }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Unable to persist transcript chunks.");
      }
    } catch (error) {
      console.error(
        "Failed to persist transcript chunks:",
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  }, []);

  const clearScheduledTranscriptPersist = useCallback(() => {
    if (transcriptPersistTimerRef.current) {
      clearTimeout(transcriptPersistTimerRef.current);
      transcriptPersistTimerRef.current = null;
    }
  }, []);

  const scheduleTranscriptPersist = useCallback(() => {
    if (transcriptPersistTimerRef.current) {
      return;
    }

    transcriptPersistTimerRef.current = setTimeout(() => {
      transcriptPersistTimerRef.current = null;
      void persistTranscriptChunks(true);
    }, TRANSCRIPT_PERSIST_THROTTLE_MS);
  }, [persistTranscriptChunks]);

  const persistConversationEndSnapshot = useCallback(
    async (
      conversationId: string | null,
      chunks: TranscriptChunkPayload[],
      endedReason: LoginPromptReason | "sign_out" | "error",
      liveUsage?: LiveUsageSnapshot,
      sttAudioTurns?: SttAudioTurnPayload[],
    ) => {
      if (!conversationId) {
        return;
      }

      try {
        const response = await fetch(
          `/api/conversations/${encodeURIComponent(conversationId)}/end`,
          {
            body: JSON.stringify({
              chunks,
              endedReason,
              liveUsage,
              sttAudioTurns:
                POST_SESSION_STT_CAPTURE_ENABLED && sttAudioTurns?.length
                  ? sttAudioTurns
                  : undefined,
            }),
            headers: { "Content-Type": "application/json" },
            method: "POST",
          },
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(payload?.error ?? "Unable to end conversation.");
        }
      } catch (error) {
        console.error(
          "Failed to persist conversation end:",
          error instanceof Error ? error.message : "Unknown error",
        );
      }
    },
    [],
  );

  const persistCurrentConversationEnd = useCallback(
    (endedReason: LoginPromptReason | "sign_out" | "error") => {
      clearScheduledTranscriptPersist();
      finalizeTranscript();
      normalizeTranscriptHistory();

      const conversationId = conversationIdRef.current;
      const chunks = buildTranscriptChunks(messagesRef.current, true);
      const liveUsage = liveUsageRef.current
        ? cloneLiveUsageSnapshot(liveUsageRef.current)
        : undefined;
      const endPromise = flushSttAudioTurns(true, true).then(() => {
        const sttAudioTurns = consumeSttAudioTurns();

        return persistConversationEndSnapshot(
          conversationId,
          chunks,
          endedReason,
          liveUsage,
          sttAudioTurns,
        );
      });

      pendingEndPromiseRef.current = endPromise;
      return endPromise.finally(() => {
        if (pendingEndPromiseRef.current === endPromise) {
          pendingEndPromiseRef.current = null;
        }
      });
    },
    [
      clearScheduledTranscriptPersist,
      consumeSttAudioTurns,
      finalizeTranscript,
      flushSttAudioTurns,
      normalizeTranscriptHistory,
      persistConversationEndSnapshot,
    ],
  );

  const persistCurrentConversationEndInBackground = useCallback(
    (endedReason: LoginPromptReason | "sign_out" | "error") => {
      clearScheduledTranscriptPersist();
      finalizeTranscript();
      normalizeTranscriptHistory();

      const conversationId = conversationIdRef.current;
      const chunks = buildTranscriptChunks(messagesRef.current, true);
      const liveUsage = liveUsageRef.current
        ? cloneLiveUsageSnapshot(liveUsageRef.current)
        : undefined;
      const sttAudioTurns = consumeSttAudioTurns();
      const endPromise = persistConversationEndSnapshot(
        conversationId,
        chunks,
        endedReason,
        liveUsage,
        sttAudioTurns,
      );

      pendingEndPromiseRef.current = endPromise;
      void endPromise.finally(() => {
        if (pendingEndPromiseRef.current === endPromise) {
          pendingEndPromiseRef.current = null;
        }
      });

      return endPromise;
    },
    [
      clearScheduledTranscriptPersist,
      consumeSttAudioTurns,
      finalizeTranscript,
      normalizeTranscriptHistory,
      persistConversationEndSnapshot,
    ],
  );

  const claimConversation = useCallback(async (conversationId?: string) => {
    if (!conversationId) {
      return;
    }

    try {
      await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/claim`, {
        method: "POST",
      });
    } catch (error) {
      console.error(
        "Failed to claim guest conversation:",
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  }, []);

  const moveToErrorState = useCallback(
    async (error: string | LiveError) => {
      const detail = typeof error === "string" ? error : error.detail;
      const title = typeof error === "string" ? "connection lost" : error.title ?? "connection lost";

      const endPromise = persistCurrentConversationEnd("error");
      await endPromise;
      await resetSessionRefs();
      conversationIdRef.current = null;
      setIsSpeaking(false);
      setAppState("error");
      setStatusText(title);
      setErrorDetail(detail);
    },
    [persistCurrentConversationEnd, resetSessionRefs],
  );

  const persistResumeContext = useCallback((reason: LoginPromptReason) => {
    if (typeof window === "undefined") {
      return;
    }

    const style = currentStyleRef.current;
    if (!style) {
      return;
    }

    const context: ResumeContext = {
      selectedStyle: style,
      conversationId: conversationIdRef.current ?? undefined,
      messages: getRecentStableMessages(messagesRef.current),
      practiceContext: practiceContextRef.current ?? undefined,
      reason,
      createdAt: Date.now(),
    };

    window.sessionStorage.setItem(RESUME_CONTEXT_KEY, JSON.stringify(context));
  }, []);

  const endAnonymousSession = useCallback(
    async (reason: LoginPromptReason) => {
      const endPromise = persistCurrentConversationEnd(reason);
      persistResumeContext(reason);
      await endPromise;
      await resetSessionRefs();

      trialStartedAtRef.current = null;
      setIsSpeaking(false);
      setTrialConsumed(true);
      setLoginPromptReason(reason);
      setStatusText("the glow is waiting");

      if (messagesRef.current.length > 0) {
        setAppState("chatting");
      }
    },
    [persistCurrentConversationEnd, persistResumeContext, resetSessionRefs],
  );

  const startAnonymousTrialTimer = useCallback(() => {
    if (
      isSignedInRef.current ||
      trialConsumedRef.current ||
      trialTimerRef.current
    ) {
      return;
    }

    trialStartedAtRef.current = Date.now();
    setTrialRemainingMs(ANONYMOUS_TRIAL_MS);

    trialIntervalRef.current = setInterval(() => {
      if (!trialStartedAtRef.current) {
        return;
      }

      const elapsed = Date.now() - trialStartedAtRef.current;
      setTrialRemainingMs(Math.max(0, ANONYMOUS_TRIAL_MS - elapsed));
    }, 1000);

    trialTimerRef.current = setTimeout(() => {
      trialTimerRef.current = null;
      if (trialIntervalRef.current) {
        clearInterval(trialIntervalRef.current);
        trialIntervalRef.current = null;
      }
      setTrialRemainingMs(0);
      void endAnonymousSession("time_limit");
    }, ANONYMOUS_TRIAL_MS);
  }, [endAnonymousSession]);

  const loadFeedbackReport = useCallback(
    async (
      conversationId: string,
      shortReview: FeedbackShortReview,
      shortReviewSource: FeedbackShortReviewSource,
    ) => {
      const requestId = feedbackReportRequestRef.current + 1;
      feedbackReportRequestRef.current = requestId;
      feedbackReportConversationIdRef.current = conversationId;

      const setActiveFeedbackReportState = (
        state: FeedbackReportModalState,
        options: { openModal?: boolean } = {},
      ) => {
        if (feedbackReportRequestRef.current === requestId) {
          setFeedbackReportState(state);
          if (options.openModal) {
            setIsFeedbackReportModalOpen(true);
          }
        }
      };

      const isActiveRequest = () => feedbackReportRequestRef.current === requestId;

      setActiveFeedbackReportState(
        {
          status: POST_SESSION_STT_CAPTURE_ENABLED ? "loading" : "skipped",
          reportUrl: `/reports/${encodeURIComponent(conversationId)}`,
          shortReview,
          suggestions: [],
        },
        { openModal: true },
      );

      if (!POST_SESSION_STT_CAPTURE_ENABLED) {
        return;
      }

      for (let attempt = 0; attempt < FEEDBACK_REPORT_MAX_POLLS; attempt += 1) {
        if (!isActiveRequest()) {
          return;
        }

        try {
          const response = await fetch(
            `/api/conversations/${encodeURIComponent(conversationId)}/feedback-report`,
          );
          const payload = (await response.json().catch(() => null)) as
            | FeedbackReportPayload
            | null;
          const report = payload?.feedbackReport;

          if (!response.ok || !report?.status) {
            throw new Error(payload?.error ?? "feedback unavailable");
          }

          if (report.status === "ready" && report.report) {
            setActiveFeedbackReportState({
              detailedReview: buildFeedbackDetailedReview(report.report),
              reportUrl: `/reports/${encodeURIComponent(conversationId)}`,
              status: "ready",
              shortReview,
              suggestions: (report.report.suggestions ?? []).slice(0, 3),
            });
            return;
          }

          if (report.status === "failed" || report.status === "skipped") {
            setActiveFeedbackReportState({
              reportUrl: `/reports/${encodeURIComponent(conversationId)}`,
              status: report.status,
              shortReview,
              suggestions: [],
            });
            return;
          }
        } catch (error) {
          if (attempt >= 2) {
            setActiveFeedbackReportState({
              reportUrl: `/reports/${encodeURIComponent(conversationId)}`,
              status: "failed",
              shortReview,
              suggestions: [],
            });
            return;
          }
        }

        await new Promise((resolve) =>
          setTimeout(resolve, FEEDBACK_REPORT_POLL_MS),
        );
      }

      setActiveFeedbackReportState({
        reportUrl: `/reports/${encodeURIComponent(conversationId)}`,
        status: "failed",
        shortReview,
        suggestions: [],
      });
    },
    [],
  );

  const resetFeedbackReport = useCallback(() => {
    feedbackReportRequestRef.current += 1;
    feedbackReportConversationIdRef.current = null;
    setFeedbackReportState(null);
    setIsFeedbackReportModalOpen(false);
  }, []);

  const handleFeedbackReportClose = useCallback(() => {
    setIsFeedbackReportModalOpen(false);
  }, []);

  const handleFeedbackReportOpen = useCallback(() => {
    setIsFeedbackReportModalOpen(true);
  }, []);

  const handleDisconnect = useCallback(() => {
    if (isEndingRef.current) {
      return;
    }

    isEndingRef.current = true;
    const endedConversationId = conversationIdRef.current;
    const endedPracticeContext = practiceContextRef.current;
    const endedTranscriptText = buildShortReviewTranscriptText(messagesRef.current);
    const hasMessages = messagesRef.current.some((message) =>
      message.text.trim(),
    );
    const shortReviewSource: FeedbackShortReviewSource = {
      practiceContext: endedPracticeContext,
      transcriptText: endedTranscriptText,
    };
    const shortReview = buildPracticeShortReview(shortReviewSource);

    if (!isSignedInRef.current && appState !== "error") {
      persistResumeContext("manual_end");
      void persistCurrentConversationEndInBackground("manual_end");
      void resetSessionRefs()
        .catch((error) => {
          console.error(
            "Failed to reset session refs:",
            error instanceof Error ? error.message : "Unknown error",
          );
        })
        .finally(() => {
          isEndingRef.current = false;
        });

      trialStartedAtRef.current = null;
      setIsSpeaking(false);
      setTrialConsumed(true);
      setLoginPromptReason("manual_end");
      setStatusText("the glow is waiting");

      if (hasMessages) {
        setAppState("chatting");
      }

      if (endedConversationId && hasMessages) {
        void loadFeedbackReport(
          endedConversationId,
          shortReview,
          shortReviewSource,
        );
      }
      return;
    }

    void persistCurrentConversationEndInBackground("manual_end");
    void resetSessionRefs()
      .catch((error) => {
        console.error(
          "Failed to reset session refs:",
          error instanceof Error ? error.message : "Unknown error",
        );
      })
      .finally(() => {
        isEndingRef.current = false;
      });

    if (endedConversationId && hasMessages) {
      void loadFeedbackReport(
        endedConversationId,
        shortReview,
        shortReviewSource,
      );
    }
    conversationIdRef.current = null;
    currentStyleRef.current = null;
    practiceContextRef.current = null;
    setMessages([]);
    messagesRef.current = [];
    setErrorDetail("");
    setIsSpeaking(false);
    setPracticeContext(null);
    setHasPendingWelcomeStart(false);
    setStatusText("the glow is waiting");
    setAppState("welcome");
  }, [
    appState,
    loadFeedbackReport,
    persistCurrentConversationEndInBackground,
    persistResumeContext,
    resetSessionRefs,
  ]);

  const handleLetItFade = useCallback(async () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(RESUME_CONTEXT_KEY);
      window.sessionStorage.removeItem(PENDING_WELCOME_START_KEY);
    }
    clearCurrentReportPracticeSeed();

    await resetSessionRefs();
    conversationIdRef.current = null;
    currentStyleRef.current = null;
    trialStartedAtRef.current = null;
    setLoginPromptReason(null);
    setMessages([]);
    messagesRef.current = [];
    setErrorDetail("");
    setIsSpeaking(false);
    setPracticeContext(null);
    practiceContextRef.current = null;
    resetFeedbackReport();
    setTrialRemainingMs(ANONYMOUS_TRIAL_MS);
    setHasPendingWelcomeStart(false);
    setStatusText("the glow is waiting");
    setAppState("welcome");
  }, [clearCurrentReportPracticeSeed, resetFeedbackReport, resetSessionRefs]);

  const handleSignIn = useCallback(async () => {
    let endPromise = pendingEndPromiseRef.current;

    if (loginPromptReason) {
      endPromise = endPromise ?? persistCurrentConversationEnd(loginPromptReason);
      persistResumeContext(loginPromptReason);
    }

    await endPromise;
    await resetSessionRefs();
    trialStartedAtRef.current = null;
    setIsSpeaking(false);
    void signIn("google", { callbackUrl: "/" });
  }, [
    loginPromptReason,
    persistCurrentConversationEnd,
    persistResumeContext,
    resetSessionRefs,
  ]);

  const handleAccountSignIn = useCallback(() => {
    if (authStatus === "loading" || isSignedInRef.current) {
      return;
    }

    if (appState === "connecting" || appState === "chatting") {
      setLoginPromptReason("manual_sign_in");
      return;
    }

    void signIn("google", { callbackUrl: "/" });
  }, [appState, authStatus]);

  const handleLoginPromptDismiss = useCallback(async () => {
    if (loginPromptReason === "manual_sign_in") {
      setLoginPromptReason(null);
      return;
    }

    await handleLetItFade();
  }, [handleLetItFade, loginPromptReason]);

  const handleSignOut = useCallback(async () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(RESUME_CONTEXT_KEY);
      window.sessionStorage.removeItem(PENDING_WELCOME_START_KEY);
    }
    clearCurrentReportPracticeSeed();

    const endPromise =
      appState === "connecting" || appState === "chatting"
        ? persistCurrentConversationEnd("sign_out")
        : null;

    await endPromise;
    await resetSessionRefs();
    conversationIdRef.current = null;
    currentStyleRef.current = null;
    trialStartedAtRef.current = null;
    setLoginPromptReason(null);
    setMessages([]);
    messagesRef.current = [];
    setErrorDetail("");
    setIsSpeaking(false);
    setPracticeContext(null);
    practiceContextRef.current = null;
    resetFeedbackReport();
    setTrialConsumed(false);
    setTrialRemainingMs(ANONYMOUS_TRIAL_MS);
    setHasPendingWelcomeStart(false);
    setStatusText("the glow is waiting");
    setAppState("welcome");

    void signOut({ callbackUrl: "/" });
  }, [
    appState,
    clearCurrentReportPracticeSeed,
    persistCurrentConversationEnd,
    resetFeedbackReport,
    resetSessionRefs,
  ]);

  const persistScenarioContext = useCallback(
    async (scenarioContext: ScenarioPracticeContext) => {
      const conversationId = conversationIdRef.current;

      if (!conversationId) {
        return;
      }

      try {
        const response = await fetch(
          `/api/conversations/${encodeURIComponent(conversationId)}/scenario-context`,
          {
            body: JSON.stringify({ practiceContext: scenarioContext }),
            headers: { "Content-Type": "application/json" },
            method: "PATCH",
          },
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(payload?.error ?? "Unable to save scenario context.");
        }
      } catch (error) {
        console.error(
          "Failed to persist scenario context:",
          error instanceof Error ? error.message : "Unknown error",
        );
      }
    },
    [],
  );

  const trackCriticalFactWrite = useCallback((write: Promise<unknown>) => {
    const trackedWrite = write.finally(() => {
      criticalFactWritesRef.current.delete(trackedWrite);
    });

    criticalFactWritesRef.current.add(trackedWrite);
    void trackedWrite.catch((error) => {
      console.error(
        "Critical fact write failed:",
        error instanceof Error ? error.message : "Unknown error",
      );
    });
  }, []);

  const flushCriticalFactWrites = useCallback(async () => {
    const pendingWrites = Array.from(criticalFactWritesRef.current);

    if (!pendingWrites.length) {
      return;
    }

    const result = await waitForCriticalFactWrites(
      pendingWrites,
      CRITICAL_FACT_WRITE_FLUSH_TIMEOUT_MS,
    );

    if (result.timedOut) {
      console.error("Critical fact writes did not finish before session start.");
      return;
    }

    if (result.rejectedCount > 0) {
      console.error(
        `Critical fact writes finished with ${result.rejectedCount} failure(s).`,
      );
    }
  }, []);

  const persistUserNameFact = useCallback(async (
    text: string,
    conversationId: string,
  ) => {
    const response = await fetch("/api/memory/name", {
      body: JSON.stringify({
        conversationId,
        text,
      }),
      headers: { "Content-Type": "application/json" },
      method: "PATCH",
    });
    const payload = (await response.json().catch(() => null)) as
      | NameFactApiResponse
      | null;

    if (!response.ok) {
      throw new CriticalFactWriteError(
        payload?.error ?? "Unable to save name.",
        response.status,
      );
    }

    return payload;
  }, []);

  const startReturningScenarioPractice = useCallback(async () => {
    const scenarioContext = returningScenarioContextRef.current;
    const targetLanguageName = targetLanguageNameRef.current;

    if (!scenarioContext || !targetLanguageName) {
      return false;
    }

    practiceContextRef.current = scenarioContext;
    setPracticeContext(scenarioContext);
    onboardingPhaseRef.current = "active_practice";
    await persistScenarioContext(scenarioContext);

    return true;
  }, [persistScenarioContext]);

  const processScenarioIntent = useCallback(
    async (text: string, phase: OnboardingPhase) => {
      const cleanText = text.replace(/\s+/g, " ").trim();

      if (
        !cleanText ||
        onboardingPhaseRef.current === "active_practice" ||
        !isScenarioIntentPhase(phase)
      ) {
        return;
      }

      if (scenarioIntentInFlightRef.current) {
        queuedScenarioIntentRef.current = { phase, text: cleanText };
        return;
      }

      const requestId = scenarioIntentRequestIdRef.current + 1;
      scenarioIntentRequestIdRef.current = requestId;
      scenarioIntentInFlightRef.current = true;

      try {
        const profile = onboardingLanguageProfileRef.current;
        const response = await fetch("/api/scenario-intent", {
          body: JSON.stringify({
            knownTargetLanguageName: targetLanguageNameRef.current,
            nativeLanguageName: profile.nativeLanguageName,
            text: cleanText,
          }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        });
        const payload = (await response.json().catch(() => null)) as
          | ScenarioIntentApiResponse
          | null;

        if (requestId !== scenarioIntentRequestIdRef.current) {
          return;
        }

        if (!response.ok || !payload?.intent) {
          throw new Error(payload?.error ?? "Unable to parse scenario intent.");
        }

        const intent = payload.intent;

        if (intent.targetLanguageName) {
          targetLanguageNameRef.current = intent.targetLanguageName;
        }

        if (
          intent.status === "ready" &&
          intent.scenarioId &&
          targetLanguageNameRef.current
        ) {
          const scenarioContext = createScenarioPresetPracticeContext({
            scenarioId: intent.scenarioId,
            selectionSource: "auto",
          });

          practiceContextRef.current = scenarioContext;
          setPracticeContext(scenarioContext);
          onboardingPhaseRef.current = "active_practice";
          await persistScenarioContext(scenarioContext);
          return;
        }

        if (intent.status === "needs_scenario" && targetLanguageNameRef.current) {
          onboardingPhaseRef.current = "collecting_scenario";
        }
      } catch (error) {
        console.error(
          "Scenario intent parsing failed:",
          error instanceof Error ? error.message : "Unknown error",
        );
      } finally {
        if (requestId === scenarioIntentRequestIdRef.current) {
          scenarioIntentInFlightRef.current = false;
        }

        const queuedIntent = queuedScenarioIntentRef.current;
        queuedScenarioIntentRef.current = null;

        if (
          queuedIntent &&
          onboardingPhaseRef.current !== "active_practice" &&
          queuedIntent.text !== cleanText
        ) {
          setTimeout(() => {
            void processScenarioIntent(queuedIntent.text, queuedIntent.phase);
          }, 0);
        }
      }
    },
    [persistScenarioContext],
  );

  const scheduleScenarioIntentParse = useCallback(
    (text: string, phase: OnboardingPhase) => {
      if (!isScenarioIntentPhase(phase)) {
        return;
      }

      clearScenarioIntentParseTimer();
      scenarioIntentParseTimerRef.current = setTimeout(() => {
        scenarioIntentParseTimerRef.current = null;
        void processScenarioIntent(text, phase);
      }, SCENARIO_INTENT_PARSE_DELAY_MS);
    },
    [clearScenarioIntentParseTimer, processScenarioIntent],
  );

  const handleStyleSelect = useCallback(
    async (
      style: StyleVariant,
      options?: {
        initialClientText?: string;
        reportPracticeSeed?: ReportPracticeSeed | null;
        resumeMessages?: Message[];
        welcomeProfile?: OnboardingLanguageProfile | null;
      },
    ) => {
      if (!isSignedInRef.current && trialConsumedRef.current) {
        setLoginPromptReason("time_limit");
        return;
      }

      await flushCriticalFactWrites();

      const welcomeProfile = options?.welcomeProfile ?? null;
      const reportPracticeSeed = options?.reportPracticeSeed ?? null;
      const initialMessages = options?.resumeMessages ?? [];
      const isWelcomeSession = Boolean(
        welcomeProfile && !initialMessages.length && !reportPracticeSeed,
      );
      setAppState("connecting");
      setStatusText(welcomeProfile?.connectingText ?? "connecting...");
      setErrorDetail("");
      setLoginPromptReason(null);
      resetFeedbackReport();
      setMessages(initialMessages);
      messagesRef.current = initialMessages;
      setSelectedStyle(style);
      storeVoiceStyle(style);
      currentStyleRef.current = style;
      conversationIdRef.current = null;
      liveUsageRef.current = null;
      trialStartedAtRef.current = null;
      agentResponseStartedRef.current = false;
      lateUserTranscriptUntilRef.current = 0;
      forceNextUserTurnRef.current = false;
      onboardingPhaseRef.current = isWelcomeSession ? "asking_name" : "idle";
      targetLanguageNameRef.current = null;
      returningScenarioContextRef.current = null;
      clearNameSilenceTimer();
      clearScenarioIntentParseTimer();
      setShowTemporaryNicknameOption(false);

      try {
        const conversationResponse = await fetch("/api/conversations", {
          body: JSON.stringify({
            practiceContext: practiceContextRef.current ?? undefined,
            practiceTarget: reportPracticeSeed ?? undefined,
            style,
          }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        });
        const conversationPayload = (await conversationResponse.json()) as {
          conversationId?: string;
          ownerKind?: "guest" | "user";
          previousFacts?: VerifiedUserFact[];
          previousSoftMemories?: SoftContinuityMemory[];
          previousRecastErrorPatterns?: RecastErrorPattern[];
          previousStyleAdaptationSignals?: PromptStyleAdaptationSignal[];
          previousPracticeStyle?: MemoryPracticeStyle;
          previousScenarioContext?: unknown;
          previousSummary?: string;
          error?: string;
        };

        if (!conversationResponse.ok || !conversationPayload.conversationId) {
          throw new Error(
            conversationPayload.error ?? "Unable to create conversation.",
          );
        }

        conversationIdRef.current = conversationPayload.conversationId;
        const previousFacts = conversationPayload.previousFacts ?? [];
        const verifiedUserName = getVerifiedUserName(
          previousFacts,
        );
        const verifiedTargetLanguageName =
          getVerifiedTargetLanguageName(previousFacts);
        const previousScenarioContext = verifiedTargetLanguageName
          ? parseScenarioPracticeContext(
              conversationPayload.previousScenarioContext,
              { allowResolvedScene: true },
            )
          : null;
        const previousScenarioPreset =
          previousScenarioContext?.mode === "scenario_preset"
            ? getScenarioPreset(previousScenarioContext.scenarioId)
            : undefined;
        targetLanguageNameRef.current = verifiedTargetLanguageName || null;
        returningScenarioContextRef.current = previousScenarioContext;
        const returningWelcomeContext: ReturningWelcomeContext | undefined =
          verifiedUserName
            ? {
                recentScenarioLabel: previousScenarioContext
                  ? getScenarioLabelZh(previousScenarioContext)
                  : undefined,
                recentScenarioPromptLabel: previousScenarioPreset?.promptLabel,
                recentScenarioRoleLabel: previousScenarioPreset?.roleLabel,
                recentScenarioUserGoal: previousScenarioPreset?.userGoal,
                targetLanguageName: verifiedTargetLanguageName || undefined,
              }
            : undefined;
        const returningOnboardingPhase: OnboardingPhase =
          verifiedTargetLanguageName && previousScenarioContext
            ? "confirming_recent_scenario"
            : verifiedTargetLanguageName
              ? "collecting_scenario"
              : "asking_target_language";
        if (isWelcomeSession && verifiedUserName) {
          onboardingPhaseRef.current = returningOnboardingPhase;
        }
        const systemPrompt = buildLiveSystemPrompt(
          style,
          options?.resumeMessages ?? [],
          practiceContextRef.current,
          welcomeProfile,
          conversationPayload.previousSummary,
          conversationPayload.previousFacts ?? [],
          conversationPayload.previousSoftMemories ?? [],
          conversationPayload.previousRecastErrorPatterns ?? [],
          conversationPayload.previousStyleAdaptationSignals ?? [],
          conversationPayload.previousPracticeStyle,
          returningWelcomeContext,
          reportPracticeSeed,
        );
        const storedVoicePreference = readStoredVoicePreference();
        const voiceName = storedVoicePreference
          ? getVoiceNameForPreference(storedVoicePreference)
          : getVoiceName(style);
        const liveModel = getDefaultLiveModel();
        const initialClientText =
          options?.initialClientText ??
          (reportPracticeSeed
            ? buildReportPracticeSeedStartSignal(reportPracticeSeed)
            : isWelcomeSession && verifiedUserName
            ? buildReturningWelcomeStartSignal(
                welcomeProfile!,
                verifiedUserName,
                returningWelcomeContext,
              )
            : isWelcomeSession && welcomeProfile
              ? buildWelcomeStartSignal(welcomeProfile)
              : practiceContextRef.current && initialMessages.length === 0
                ? buildScenarioPracticeStartSignal(practiceContextRef.current)
                : undefined);
        liveUsageRef.current = createLiveUsageSnapshot({
          model: liveModel,
          voiceName,
        });

        const tokenResponse = await fetch("/api/live-token", {
          body: JSON.stringify({
            model: liveModel,
            systemPrompt,
            voiceName,
          }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        });
        const tokenPayload = (await tokenResponse.json()) as {
          token?: string;
          isAuthenticated?: boolean;
          error?: string;
        };

        if (!tokenResponse.ok || !tokenPayload.token) {
          throw new Error(tokenPayload.error ?? "Unable to load Gemini Live token.");
        }

        const player = new AudioPlayer((playing) => {
          setIsSpeaking(playing);
        });
        await player.resume();
        playerRef.current = player;
        const isAnonymousLiveSession = !tokenPayload.isAuthenticated;

        const client = new GeminiLiveClient({
          onAudio: (pcmData) => {
            markAgentResponseStarted();
            void player.play(pcmData);
            if (isAnonymousLiveSession) {
              startAnonymousTrialTimer();
            }
          },
          onUserTranscript: (text) => {
            setStatusText("listening...");
            const onboardingPhaseBeforeTranscript = onboardingPhaseRef.current;
            const voicePreference = inferVoicePreference(text);
            if (voicePreference) {
              const preferredStyle =
                getStyleForVoicePreference(voicePreference);
              storeVoicePreference(voicePreference);
              setSelectedStyle(preferredStyle);
              storeVoiceStyle(preferredStyle);
              currentStyleRef.current = preferredStyle;
            }
            if (onboardingPhaseRef.current !== "active_practice") {
              clearNameSilenceTimer();
              setShowTemporaryNicknameOption(false);
              if (
                onboardingPhaseBeforeTranscript === "asking_name" ||
                onboardingPhaseBeforeTranscript === "name_encouraged" ||
                onboardingPhaseBeforeTranscript === "nickname_suggested"
              ) {
                const conversationId = conversationIdRef.current;

                if (conversationId && isSignedInRef.current) {
                  trackCriticalFactWrite(
                    retryCriticalFactWrite(
                      () => persistUserNameFact(text, conversationId),
                      { retryDelaysMs: CRITICAL_FACT_WRITE_RETRY_DELAYS_MS },
                    ),
                  );
                }
                onboardingPhaseRef.current = "asking_target_language";
              }
            }
            const message = upsertTranscriptMessage(text, true);
            if (message) {
              bindSttAudioToUserMessage(message.id, message.text);
            }
            scheduleTranscriptPersist();
            if (
              onboardingPhaseBeforeTranscript === "confirming_recent_scenario" &&
              isReturningScenarioContinuation(text)
            ) {
              void startReturningScenarioPractice();
              return;
            }
            scheduleScenarioIntentParse(text, onboardingPhaseRef.current);
          },
          onAgentTranscript: (text) => {
            setStatusText("talking...");
            markAgentResponseStarted();
            upsertTranscriptMessage(text, false);
            scheduleTranscriptPersist();
          },
          onUsageMetadata: (usageMetadata) => {
            if (liveUsageRef.current) {
              recordLiveUsageMetadata(liveUsageRef.current, usageMetadata);
            }
          },
          onTurnComplete: () => {
            agentResponseStartedRef.current = false;
            lateUserTranscriptUntilRef.current = 0;
            forceNextUserTurnRef.current = false;
            clearScheduledTranscriptPersist();
            finalizeTranscript("agent");
            void persistTranscriptChunks();
            setStatusText("listening...");
            if (isWelcomeSession) {
              scheduleNameSilencePrompt();
            }
          },
          onInterrupted: () => {
            player.stop();
            clearNameSilenceTimer();
            setShowTemporaryNicknameOption(false);
            finalizeSttCurrentTurn("interrupted");
            void flushSttAudioTurnsIfNeeded();
            agentResponseStartedRef.current = false;
            lateUserTranscriptUntilRef.current = 0;
            forceNextUserTurnRef.current = true;
            clearScheduledTranscriptPersist();
            finalizeTranscript("agent");
            void persistTranscriptChunks();
            setStatusText("listening...");
          },
          onSetupComplete: async () => {
            const capture = await startAudioCapture((pcmBuffer) => {
              captureSttAudioChunk(pcmBuffer);
              if (client.sendAudio(pcmBuffer) && liveUsageRef.current) {
                recordClientAudioChunk(
                  liveUsageRef.current,
                  pcmBuffer.byteLength,
                );
              }
            });

            captureRef.current = capture;
            setAppState("chatting");
            setStatusText("listening...");
            onboardingPhaseRef.current = isWelcomeSession
              ? verifiedUserName
                ? returningOnboardingPhase
                : "asking_name"
              : "idle";

            if (isAnonymousLiveSession) {
              startAnonymousTrialTimer();
            }
          },
          onError: (detail) => {
            if (
              !isSignedInRef.current &&
              (trialStartedAtRef.current || messagesRef.current.length > 0)
            ) {
              void endAnonymousSession("disconnect");
              return;
            }

            void moveToErrorState(detail);
          },
        });

        clientRef.current = client;

        await client.connect({
          apiKey: tokenPayload.token,
          initialClientText,
          systemPrompt,
          voiceName,
          model: liveModel,
        });
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : "Failed to initialize the live session.";
        await moveToErrorState(detail);
      }
    },
    [
      bindSttAudioToUserMessage,
      captureSttAudioChunk,
      endAnonymousSession,
      clearScheduledTranscriptPersist,
      clearNameSilenceTimer,
      clearScenarioIntentParseTimer,
      finalizeSttCurrentTurn,
      finalizeTranscript,
      flushCriticalFactWrites,
      flushSttAudioTurnsIfNeeded,
      markAgentResponseStarted,
      moveToErrorState,
      persistTranscriptChunks,
      persistUserNameFact,
      resetFeedbackReport,
      scheduleTranscriptPersist,
      scheduleScenarioIntentParse,
      scheduleNameSilencePrompt,
      startReturningScenarioPractice,
      startAnonymousTrialTimer,
      trackCriticalFactWrite,
      upsertTranscriptMessage,
    ],
  );

  const handleWelcomeVoiceClick = useCallback(() => {
    if (authStatus === "loading") {
      return;
    }

    const profile = onboardingLanguageProfileRef.current;
    setErrorDetail("");
    setLoginPromptReason(null);

    if (!isSignedInRef.current) {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(PENDING_WELCOME_START_KEY, "1");
      }

      setHasPendingWelcomeStart(true);
      setStatusText(profile.signingInText);
      void signIn("google", { callbackUrl: "/" });
      return;
    }

    const style = selectedStyle ?? getDefaultWelcomeStyle();
    const seedForNextSession = consumeCurrentReportPracticeSeed();
    setPracticeContext(null);
    practiceContextRef.current = null;
    returningScenarioContextRef.current = null;
    setHasPendingWelcomeStart(false);
    void handleStyleSelect(style, {
      reportPracticeSeed: seedForNextSession,
      welcomeProfile: profile,
    });
  }, [
    authStatus,
    consumeCurrentReportPracticeSeed,
    handleStyleSelect,
    selectedStyle,
  ]);

  const handleTemporaryNicknameAccept = useCallback(() => {
    const client = clientRef.current;

    if (!client) {
      return;
    }

    clearNameSilenceTimer();
    setShowTemporaryNicknameOption(false);
    onboardingPhaseRef.current = "asking_target_language";
    client.sendClientText(
      buildTemporaryNicknameAcceptedSignal(onboardingLanguageProfileRef.current),
    );
  }, [clearNameSilenceTimer]);

  useEffect(() => {
    if (authStatus !== "authenticated" || typeof window === "undefined") {
      return;
    }

    if (window.sessionStorage.getItem(PENDING_WELCOME_START_KEY) !== "1") {
      return;
    }

    window.sessionStorage.removeItem(PENDING_WELCOME_START_KEY);
    setHasPendingWelcomeStart(true);
    setStatusText("the glow is waiting");
    setAppState("welcome");
  }, [authStatus]);

  useEffect(() => {
    if (authStatus !== "authenticated" || typeof window === "undefined") {
      return;
    }

    const rawContext = window.sessionStorage.getItem(RESUME_CONTEXT_KEY);
    if (!rawContext) {
      return;
    }

    window.sessionStorage.removeItem(RESUME_CONTEXT_KEY);
    clearCurrentReportPracticeSeed();

    try {
      const context = JSON.parse(rawContext) as ResumeContext;
      const restoredPracticeContext = context.practiceContext
        ? parseScenarioPracticeContext(context.practiceContext)
        : null;
      if (restoredPracticeContext) {
        setPracticeContext(restoredPracticeContext);
        practiceContextRef.current = restoredPracticeContext;
      }
      const resumeMessages = (context.messages ?? []).map((message) => ({
        ...message,
        isStreaming: false,
        isResumeContext: true,
      }));
      setIsResumingAfterLogin(true);
      void claimConversation(context.conversationId)
        .then(() =>
          handleStyleSelect(context.selectedStyle, {
            resumeMessages,
          }),
        )
        .finally(() => {
          setIsResumingAfterLogin(false);
        });
    } catch {
      setIsResumingAfterLogin(false);
    }
  }, [
    authStatus,
    claimConversation,
    clearCurrentReportPracticeSeed,
    handleStyleSelect,
  ]);

  useEffect(() => {
    return () => {
      void resetSessionRefs();
    };
  }, [resetSessionRefs]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-abyss">
      <MarineSnow />
      <AccountBar
        authStatus={authStatus}
        isSignedIn={isSignedIn}
        onSignIn={handleAccountSignIn}
        onSignOut={() => void handleSignOut()}
        quotaLabel="30 分钟会话"
        trialConsumed={trialConsumed}
        trialRemainingMs={trialRemainingMs}
        userEmail={session?.user?.email}
        userImage={session?.user?.image}
        userName={session?.user?.name}
      />

      {appState === "welcome" && (
        <section className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-8 pt-16 sm:pt-24">
          <div className="mx-auto flex h-full w-full max-w-[480px] flex-col items-center">
            <JellyfishAvatar isSpeaking={false} isDimmed={false} />

            <div className="flex min-h-0 w-full flex-1 items-center justify-center px-2 pb-8 pt-4">
              <p className="chat-text glow-agent max-w-[24rem] animate-message-enter break-words text-center">
                {reportPracticeSeed
                  ? buildReportPracticeSeedWelcomeText(reportPracticeSeed)
                  : onboardingLanguageProfile.welcomeText}
              </p>
            </div>

            <div className="flex flex-col items-center gap-4 pb-[max(32px,env(safe-area-inset-bottom))]">
              <VoiceButton
                isActive={false}
                onClick={() => void handleWelcomeVoiceClick()}
              />
              <p className="muted-label text-center text-xs">
                {hasPendingWelcomeStart
                  ? onboardingLanguageProfile.continueButtonLabel
                  : onboardingLanguageProfile.buttonLabel}
              </p>
            </div>
          </div>
        </section>
      )}

      {appState === "connecting" && (
        <section className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-8 pt-16 sm:pt-24">
          <div className="mx-auto flex w-full max-w-[480px] flex-col items-center gap-6 sm:gap-8">
            <JellyfishAvatar isSpeaking={false} isDimmed={false} />
            <p className="glow-agent animate-status-pulse text-center text-base">
              {statusText}
            </p>
          </div>
        </section>
      )}

      {appState === "chatting" && (
        <section className="relative z-10 flex h-full flex-col items-center px-6 pb-8 pt-16 sm:pt-24">
          <div className="mx-auto flex h-full w-full max-w-[480px] flex-col items-center">
            <JellyfishAvatar isSpeaking={isSpeaking} isDimmed={false} />

            <div className="flex min-h-0 w-full flex-1 pb-6 pt-4 sm:pb-8 sm:pt-5">
              <ChatMessages messages={messages} />
            </div>

            <div className="flex flex-col items-center gap-4 pb-[max(32px,env(safe-area-inset-bottom))]">
              {showTemporaryNicknameOption ? (
                <button
                  className="min-h-11 rounded-full border border-[rgba(77,255,237,0.24)] bg-[rgba(77,255,237,0.035)] px-5 text-sm text-[rgba(192,240,236,0.82)] shadow-[0_0_18px_rgba(77,255,237,0.1),inset_0_0_14px_rgba(77,255,237,0.025)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.44)] hover:text-[rgba(192,240,236,0.96)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.64)]"
                  onClick={handleTemporaryNicknameAccept}
                  type="button"
                >
                  {onboardingLanguageProfile.nicknameAcceptLabel}
                </button>
              ) : null}
              <VoiceButton isActive onClick={() => void handleDisconnect()} />
              <button
                className="muted-label text-center text-xs transition-opacity duration-200 ease-[ease] hover:opacity-80 focus-visible:outline-none focus-visible:opacity-100"
                onClick={() => void handleDisconnect()}
                type="button"
              >
                end conversation
              </button>
            </div>
          </div>
        </section>
      )}

      {appState === "error" && (
        <section className="relative z-10 flex h-full flex-col items-center justify-center px-6 pb-8 pt-16 sm:pt-24">
          <div className="mx-auto flex w-full max-w-[480px] flex-col items-center gap-6 text-center">
            <JellyfishAvatar isSpeaking={false} isDimmed={true} />
            <div className="space-y-3">
              <p className="glow-agent text-base">{statusText}</p>
              {errorDetail ? (
                <p className="muted-label text-sm leading-relaxed">{errorDetail}</p>
              ) : null}
            </div>
            <button
              className="rounded-full border border-[rgba(255,255,255,0.18)] px-6 py-3 text-sm text-[rgba(255,255,255,0.52)] transition-opacity duration-200 ease-[ease] hover:opacity-90 focus-visible:outline-none focus-visible:opacity-100"
              onClick={() => void handleDisconnect()}
              type="button"
            >
              begin again
            </button>
          </div>
        </section>
      )}

      {feedbackReportState && isFeedbackReportModalOpen ? (
        <FeedbackReportModal
          onClose={handleFeedbackReportClose}
          state={feedbackReportState}
        />
      ) : loginPromptReason ? (
        <TrialLoginModal
          isSigningIn={authStatus === "loading" || isResumingAfterLogin}
          onDismiss={() => void handleLoginPromptDismiss()}
          onSignIn={() => void handleSignIn()}
          reason={loginPromptReason}
        />
      ) : null}

      {feedbackReportState && !isFeedbackReportModalOpen && !loginPromptReason ? (
        <FeedbackReportDock
          onOpen={handleFeedbackReportOpen}
          state={feedbackReportState}
        />
      ) : null}
    </main>
  );
}

function FeedbackReportDock({
  onOpen,
  state,
}: {
  onOpen: () => void;
  state: FeedbackReportModalState;
}) {
  if (state.status === "failed" || state.status === "skipped") {
    return null;
  }

  const label =
    state.status === "ready" ? "查看学习报告" : "学习报告整理中";

  const className =
    "fixed inset-x-6 bottom-[max(20px,env(safe-area-inset-bottom))] z-30 mx-auto flex min-h-11 max-w-[240px] items-center justify-center gap-2 rounded-full border border-[rgba(77,255,237,0.24)] bg-[rgba(3,13,28,0.72)] px-4 text-xs text-[rgba(192,240,236,0.82)] shadow-[0_0_22px_rgba(77,255,237,0.12),inset_0_0_14px_rgba(77,255,237,0.035)] backdrop-blur-[14px] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.96)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]";

  const content = (
    <>
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-[rgba(77,255,237,0.78)] shadow-[0_0_12px_rgba(77,255,237,0.42)]"
      />
      <span>{label}</span>
    </>
  );

  if (state.status === "ready" && state.reportUrl) {
    return (
      <a className={className} href={state.reportUrl}>
        {content}
      </a>
    );
  }

  return (
    <button
      className={className}
      onClick={onOpen}
      type="button"
    >
      {content}
    </button>
  );
}

function TrialLoginModal({
  isSigningIn,
  onDismiss,
  onSignIn,
  reason,
}: {
  isSigningIn: boolean;
  onDismiss: () => void;
  onSignIn: () => void;
  reason: LoginPromptReason;
}) {
  const title =
    reason === "manual_sign_in"
      ? "保存这次对话"
      : "别让这次练习消失";
  const body =
    reason === "manual_sign_in"
      ? "现在登录后，我可以保留你选择的声音和这次对话的上下文，方便你下次继续。"
      : "免费登录后，我可以记住你的练习偏好、声音选择和刚刚找到的对话节奏。";
  const dismissLabel = reason === "manual_sign_in" ? "继续练习" : "暂时不用";

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[rgba(2,8,20,0.66)] px-6 backdrop-blur-[6px]"
      role="dialog"
    >
      <div className="w-full max-w-[340px] rounded-[28px] border border-[rgba(77,255,237,0.22)] bg-[rgba(3,13,28,0.76)] px-6 py-7 text-center shadow-[0_0_40px_rgba(77,255,237,0.11),inset_0_0_28px_rgba(77,255,237,0.04)]">
        <div className="mx-auto mb-5 h-[1px] w-20 bg-[rgba(77,255,237,0.34)] shadow-[0_0_16px_rgba(77,255,237,0.32)]" />
        <h2 className="glow-agent text-[1.35rem] leading-[1.35]">
          {title}
        </h2>
        <p className="mt-4 text-sm leading-7 text-[rgba(232,228,239,0.62)]">
          {body}
        </p>
        <button
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-full border border-[rgba(77,255,237,0.42)] bg-[rgba(77,255,237,0.06)] px-5 py-3 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_22px_rgba(77,255,237,0.16),inset_0_0_18px_rgba(77,255,237,0.05)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.62)] hover:text-[rgba(192,240,236,1)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.78)] disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isSigningIn}
          onClick={onSignIn}
          type="button"
        >
          {isSigningIn ? (
            "正在登录..."
          ) : (
            <>
              <GoogleLogoIcon />
              <span>使用 Google 登录</span>
            </>
          )}
        </button>
        <button
          className="muted-label mt-5 text-xs transition-opacity duration-300 ease-[ease] hover:opacity-80 focus-visible:outline-none focus-visible:opacity-100"
          onClick={onDismiss}
          type="button"
        >
          {dismissLabel}
        </button>
      </div>
    </div>
  );
}

function GoogleLogoIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-4 w-4 shrink-0"
      viewBox="0 0 18 18"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
        fill="#4285F4"
      />
      <path
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
        fill="#34A853"
      />
      <path
        d="M3.97 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.82.96 4.05l3.01-2.33Z"
        fill="#FBBC05"
      />
      <path
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.64 8.64 0 0 0 9 0 9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function MarineSnow() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0">
      {MARINE_SNOW_PARTICLES.map((particle) => (
        <span
          key={particle.id}
          aria-hidden="true"
          className="absolute top-0 rounded-full"
          style={{
            left: particle.left,
            width: particle.size,
            height: particle.size,
            background: "#FFE4A0",
            boxShadow: "0 0 6px rgba(255, 228, 160, 0.5)",
            animation: `marine-drift ${particle.duration} linear infinite`,
            animationDelay: particle.delay,
          }}
        />
      ))}
    </div>
  );
}
