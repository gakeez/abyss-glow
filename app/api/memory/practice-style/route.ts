import { NextResponse, type NextRequest } from "next/server";
import {
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
  parseMemoryPracticeStyleInput,
  updateMemoryPracticeStyleForOwner,
} from "@/lib/memory";

export async function PATCH(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("Sign in is required.", 401);
    }

    const body = (await request.json().catch(() => ({}))) as {
      correctionMode?: unknown;
      replyLength?: unknown;
    };
    const practiceStyle = parseMemoryPracticeStyleInput(body);
    const result = await updateMemoryPracticeStyleForOwner(owner, practiceStyle);

    return NextResponse.json(result);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
