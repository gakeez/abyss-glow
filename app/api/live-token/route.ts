import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  TurnCoverage,
} from "@google/genai";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentIdentity } from "@/lib/auth";
import { getDefaultLiveModel } from "@/lib/gemini-live";

const SIGNED_IN_TOKEN_MS = 30 * 60 * 1000;
const NEW_SESSION_MS = 90 * 1000;
const MAX_SYSTEM_PROMPT_LENGTH = 24_000;
const MAX_VOICE_NAME_LENGTH = 80;
const MAX_MODEL_LENGTH = 160;

class BadRequestError extends Error {}

type LiveTokenRequestBody = {
  model?: unknown;
  systemPrompt?: unknown;
  voiceName?: unknown;
};

function readNonEmptyString(
  value: unknown,
  fieldName: string,
  maxLength: number,
) {
  if (typeof value !== "string") {
    throw new BadRequestError(`${fieldName} must be a string.`);
  }

  const normalized = value.trim();

  if (!normalized) {
    throw new BadRequestError(`${fieldName} is required.`);
  }

  if (normalized.length > maxLength) {
    throw new BadRequestError(`${fieldName} is too long.`);
  }

  return normalized;
}

function parseLiveTokenRequest(body: unknown) {
  if (!body || typeof body !== "object") {
    throw new BadRequestError("Request body must be a JSON object.");
  }

  const payload = body as LiveTokenRequestBody;
  const systemPrompt = readNonEmptyString(
    payload.systemPrompt,
    "systemPrompt",
    MAX_SYSTEM_PROMPT_LENGTH,
  );
  const voiceName = readNonEmptyString(
    payload.voiceName,
    "voiceName",
    MAX_VOICE_NAME_LENGTH,
  );
  const model =
    typeof payload.model === "string" && payload.model.trim()
      ? readNonEmptyString(payload.model, "model", MAX_MODEL_LENGTH)
      : getDefaultLiveModel();

  return { model, systemPrompt, voiceName };
}

export async function GET() {
  return NextResponse.json(
    { error: "Use POST /api/live-token with Live session config." },
    { status: 405 },
  );
}

export async function POST(request: NextRequest) {
  const identity = await getCurrentIdentity(request);

  if (!identity) {
    return NextResponse.json(
      { error: "请先登录后再开始对话。" },
      { status: 401 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured." },
      { status: 500 },
    );
  }

  let liveConfig: ReturnType<typeof parseLiveTokenRequest>;

  try {
    liveConfig = parseLiveTokenRequest(await request.json());
  } catch (error) {
    if (error instanceof BadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const now = Date.now();
  const expireTime = new Date(now + SIGNED_IN_TOKEN_MS).toISOString();
  const newSessionExpireTime = new Date(now + NEW_SESSION_MS).toISOString();

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: liveConfig.model,
          config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: {
              thinkingBudget: 0,
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: liveConfig.voiceName,
                },
              },
            },
            systemInstruction: liveConfig.systemPrompt,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: {
              turnCoverage: TurnCoverage.TURN_INCLUDES_ONLY_ACTIVITY,
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity:
                  StartSensitivity.START_SENSITIVITY_LOW,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                prefixPaddingMs: 20,
                silenceDurationMs: 1200,
              },
            },
          },
        },
        lockAdditionalFields: [],
      },
    });

    if (!token.name) {
      throw new Error("Gemini did not return an ephemeral token.");
    }

    return NextResponse.json({
      token: token.name,
      expireTime,
      isAuthenticated: true,
    });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Unable to create Gemini Live token.";

    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
