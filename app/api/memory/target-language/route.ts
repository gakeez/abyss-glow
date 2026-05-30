import { NextResponse, type NextRequest } from "next/server";
import {
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
  upsertTargetLanguageFactFromTranscriptForOwner,
} from "@/lib/memory";

const MAX_TARGET_LANGUAGE_SOURCE_TEXT_LENGTH = 240;

type TargetLanguageFactRequestBody = {
  conversationId?: unknown;
  text?: unknown;
};

export async function PATCH(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("Sign in is required.", 401);
    }

    const body = (await request.json().catch(() => ({}))) as
      TargetLanguageFactRequestBody;

    if (typeof body.text !== "string") {
      throw new MemoryRequestError("text must be a string.", 400);
    }

    const text = body.text.replace(/\s+/g, " ").trim();

    if (!text) {
      throw new MemoryRequestError("text is required.", 400);
    }

    if (typeof body.conversationId !== "string" || !body.conversationId.trim()) {
      throw new MemoryRequestError("conversationId is required.", 400);
    }

    const conversationId = body.conversationId.trim();
    const result = await upsertTargetLanguageFactFromTranscriptForOwner({
      conversationId,
      owner,
      text: text.slice(0, MAX_TARGET_LANGUAGE_SOURCE_TEXT_LENGTH),
    });

    return NextResponse.json(result);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
