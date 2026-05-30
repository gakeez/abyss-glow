import type { NextRequest } from "next/server";
import {
  memoryErrorResponse,
  parsePostSessionSttAudioTurns,
  resolveMemoryOwner,
  transcribeAndPersistPostSessionSttTurnsForOwner,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const body = (await request.json()) as {
      sttAudioTurns?: unknown;
    };
    const owner = await resolveMemoryOwner(request);
    const sttAudioTurns = parsePostSessionSttAudioTurns(body.sttAudioTurns);
    const result = await transcribeAndPersistPostSessionSttTurnsForOwner({
      owner,
      conversationId,
      sttAudioTurns,
    });

    return Response.json({ ok: true, ...result });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
