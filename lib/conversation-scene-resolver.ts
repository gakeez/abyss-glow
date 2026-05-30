import { GoogleGenAI } from "@google/genai";
import {
  CUSTOM_SCENE_PENDING_PRACTICE_MODE,
  SCENARIO_PRESETS,
  SCENE_RESOLVER_SOURCE,
  type ScenarioPracticeContext,
  type ScenarioResolvedScene,
} from "./practice-plan";
import type { FeedbackReportSourceTurn } from "./post-session-feedback-report";

export type ConversationSceneResolverResult =
  | {
      status: "resolved";
      resolvedScene: ScenarioResolvedScene;
    }
  | {
      status: "unresolved";
      reason: string;
    };

const DEFAULT_SCENE_RESOLVER_MODEL = "gemini-2.5-flash";
const MAX_SCENE_RESOLVER_TURNS = 18;
const MAX_SCENE_RESOLVER_INPUT_CHARS = 10000;
const SCENE_RESOLVER_TEXT_INTERNAL_PATTERN =
  /\b(?:evidence|confidence|source|audit|database|memory|adaptation|resolver|prompt|instruction)\b/i;
const SCENE_RESOLVER_TEXT_PRIVATE_PATTERN =
  /(?:护照|身份证|住址|家庭住址|手机号|电话|工资|薪水|病历|诊断|客户姓名|公司机密|passport|address|salary|medical|diagnosis|client name|private|confidential)/i;

type ParsedSceneResolverRecord = Record<string, unknown>;

export function getConversationSceneResolverModel() {
  return (
    process.env.GEMINI_SCENE_RESOLVER_MODEL ??
    process.env.GEMINI_FEEDBACK_REPORT_MODEL ??
    process.env.GEMINI_SUMMARY_MODEL ??
    DEFAULT_SCENE_RESOLVER_MODEL
  );
}

export async function resolveConversationSceneFromTranscript({
  model = getConversationSceneResolverModel(),
  practiceContext,
  turns,
}: {
  model?: string;
  practiceContext: ScenarioPracticeContext;
  turns: FeedbackReportSourceTurn[];
}): Promise<ConversationSceneResolverResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return { status: "unresolved", reason: "missing_api_key" };
  }

  const prompt = buildConversationSceneResolverPrompt(turns, practiceContext);

  if (!prompt) {
    return { status: "unresolved", reason: "empty_transcript" };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        maxOutputTokens: 700,
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    return parseConversationSceneResolverResponse(response.text);
  } catch (error) {
    return {
      status: "unresolved",
      reason:
        error instanceof Error
          ? `llm_error:${error.message.slice(0, 120)}`
          : "llm_error",
    };
  }
}

export function buildConversationSceneResolverPrompt(
  turns: FeedbackReportSourceTurn[],
  practiceContext: ScenarioPracticeContext,
) {
  const transcript = buildSceneResolverTranscript(turns);

  if (!transcript) {
    return "";
  }

  return `You resolve the concrete role-play scene for one completed spoken English practice conversation.

Audience: Chinese native speaker practicing spoken English.
Broad practice context:
${buildBroadPracticeContextText(practiceContext)}

Decision rules:
- Resolve the actual concrete scene in THIS conversation, such as "咖啡厅点单", "机场登机咨询", or "酒店换房".
- User turns are the strongest signal. Previous agent turns are context only.
- If the agent offered multiple options, do not choose from the option list by keyword. Choose the option the user actually selected or practiced.
- If several scenes appear, choose the latest scene that became the actual role-play after the user's explicit choice.
- If the user practiced a concrete scene but the broad preset is generic, still return the concrete scene.
- Keep labels generic. Do not include names, passport numbers, phone numbers, addresses, client names, company secrets, medical/legal/financial details, or other private details.
- Do not create long-term memory, user facts, ability labels, or preferences.
- If there is not enough signal, return status "unresolved".

Return strict JSON only:
{
  "status": "resolved" | "unresolved",
  "sceneLabelZh": "short concrete Chinese scene label",
  "sceneSummaryZh": "one Chinese sentence describing what the user practiced",
  "partnerRole": "short role label in English, for example cafe staff",
  "userGoalZh": "one Chinese sentence describing the user's goal in the scene",
  "reason": "short internal reason"
}

Transcript:
${transcript}`;
}

export function parseConversationSceneResolverResponse(
  value: string | undefined,
): ConversationSceneResolverResult {
  if (!value?.trim()) {
    return { status: "unresolved", reason: "empty_response" };
  }

  try {
    const parsed = parseSceneResolverJson(value);
    const record = parseSceneResolverRecord(parsed);

    if (!record) {
      return { status: "unresolved", reason: "invalid_shape" };
    }

    const status = parseSceneResolverText(record.status, 20);
    if (status !== "resolved") {
      return {
        status: "unresolved",
        reason:
          parseSceneResolverText(record.reason, 120) ??
          "model_returned_unresolved",
      };
    }

    const resolvedSceneLabelZh = parseSceneResolverText(
      getRecordValue(record, "sceneLabelZh", "scene_label_zh"),
      40,
    );
    const resolvedSceneSummaryZh = parseSceneResolverText(
      getRecordValue(record, "sceneSummaryZh", "scene_summary_zh"),
      160,
    );
    const resolvedPartnerRole = parseSceneResolverText(
      getRecordValue(record, "partnerRole", "partner_role"),
      90,
    );
    const resolvedUserGoalZh = parseSceneResolverText(
      getRecordValue(record, "userGoalZh", "user_goal_zh"),
      140,
    );

    if (
      !resolvedSceneLabelZh ||
      !resolvedSceneSummaryZh ||
      !resolvedPartnerRole ||
      !resolvedUserGoalZh
    ) {
      return { status: "unresolved", reason: "missing_or_unsafe_fields" };
    }

    return {
      status: "resolved",
      resolvedScene: {
        resolvedSceneSource: SCENE_RESOLVER_SOURCE,
        resolvedSceneLabelZh,
        resolvedSceneSummaryZh,
        resolvedPartnerRole,
        resolvedUserGoalZh,
      },
    };
  } catch {
    return { status: "unresolved", reason: "invalid_json" };
  }
}

function buildSceneResolverTranscript(turns: FeedbackReportSourceTurn[]) {
  const transcript = turns
    .filter((turn) => turn.sttText.trim() || turn.liveText?.trim())
    .sort((left, right) => left.sequence - right.sequence)
    .slice(0, MAX_SCENE_RESOLVER_TURNS)
    .map((turn) => {
      const agentPrompt = turn.agentPromptText?.trim()
        ? `\nPrevious agent turn: ${turn.agentPromptText.trim()}`
        : "";
      const liveText = turn.liveText?.trim()
        ? `\nLive transcript: ${turn.liveText.trim()}`
        : "";

      return `Turn ${turn.sequence}${agentPrompt}\nUser STT transcript: ${turn.sttText.trim()}${liveText}`;
    })
    .join("\n\n")
    .trim();

  return clipFromEnd(transcript, MAX_SCENE_RESOLVER_INPUT_CHARS);
}

function buildBroadPracticeContextText(context: ScenarioPracticeContext) {
  if (context.mode === CUSTOM_SCENE_PENDING_PRACTICE_MODE) {
    return [
      "- Mode: custom scene setup",
      `- Profile chips: ${context.profileChips.join(", ") || "none"}`,
      `- Current step: ${context.currentStep}`,
    ].join("\n");
  }

  const scenario = SCENARIO_PRESETS.find((preset) => preset.id === context.scenarioId);

  return [
    `- Broad scenario: ${scenario?.promptLabel ?? context.scenarioId}`,
    `- Broad partner role: ${scenario?.roleLabel ?? "friendly conversation partner"}`,
    `- Broad user goal: ${scenario?.userGoal ?? "practice a realistic short conversation"}`,
    `- Profile chips: ${context.profileChips.join(", ") || "none"}`,
    `- Current step: ${context.currentStep}`,
  ].join("\n");
}

function parseSceneResolverJson(value: string): unknown {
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

function parseSceneResolverRecord(
  value: unknown,
): ParsedSceneResolverRecord | null {
  return value && typeof value === "object"
    ? (value as ParsedSceneResolverRecord)
    : null;
}

function parseSceneResolverText(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return null;
  }

  const text = value.replace(/\s+/g, " ").trim();

  if (
    !text ||
    text.length > maxLength ||
    SCENE_RESOLVER_TEXT_INTERNAL_PATTERN.test(text) ||
    SCENE_RESOLVER_TEXT_PRIVATE_PATTERN.test(text)
  ) {
    return null;
  }

  return text;
}

function getRecordValue(
  record: ParsedSceneResolverRecord,
  camelKey: string,
  snakeKey: string,
) {
  return record[camelKey] ?? record[snakeKey];
}

function stripJsonCodeFence(value: string) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function extractJsonObject(value: string) {
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  return value.slice(start, end + 1);
}

function clipFromEnd(value: string, maxChars: number) {
  return value.length <= maxChars ? value : value.slice(value.length - maxChars);
}
