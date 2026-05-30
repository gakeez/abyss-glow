import { NextResponse, type NextRequest } from "next/server";
import { getCurrentIdentity } from "@/lib/auth";
import { parseScenarioIntentWithGemini } from "@/lib/scenario-intent-parser";

const MAX_TEXT_LENGTH = 1400;
const MAX_LANGUAGE_LENGTH = 80;

class ScenarioIntentRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type ScenarioIntentRequestBody = {
  knownTargetLanguageName?: unknown;
  nativeLanguageName?: unknown;
  text?: unknown;
};

export async function POST(request: NextRequest) {
  try {
    const identity = await getCurrentIdentity(request);

    if (!identity) {
      return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    }

    const body = (await request.json()) as ScenarioIntentRequestBody;
    const text = readRequiredString(body.text, "text", MAX_TEXT_LENGTH);
    const nativeLanguageName = readRequiredString(
      body.nativeLanguageName,
      "nativeLanguageName",
      MAX_LANGUAGE_LENGTH,
    );
    const knownTargetLanguageName = readOptionalString(
      body.knownTargetLanguageName,
      MAX_LANGUAGE_LENGTH,
    );
    const intent = await parseScenarioIntentWithGemini({
      knownTargetLanguageName,
      nativeLanguageName,
      userText: text,
    });

    return NextResponse.json({ intent });
  } catch (error) {
    if (error instanceof ScenarioIntentRequestError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    console.error(
      "Scenario intent parsing failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "Scenario intent parsing failed." },
      { status: 500 },
    );
  }
}

function readRequiredString(
  value: unknown,
  fieldName: string,
  maxLength: number,
) {
  if (typeof value !== "string") {
    throw new ScenarioIntentRequestError(`${fieldName} must be a string.`, 400);
  }

  const normalized = value.replace(/\s+/g, " ").trim();

  if (!normalized) {
    throw new ScenarioIntentRequestError(`${fieldName} is required.`, 400);
  }

  return normalized.slice(0, maxLength);
}

function readOptionalString(value: unknown, maxLength: number) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, maxLength) : null;
}
