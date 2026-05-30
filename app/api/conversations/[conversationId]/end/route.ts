import type { NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  finalizeConversationEndForOwner,
  memoryErrorResponse,
  parsePostSessionSttAudioTurns,
  parseTranscriptChunks,
  resolveMemoryOwner,
  runConversationPostProcessForOwner,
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
      chunks?: unknown;
      endedReason?: unknown;
      liveUsage?: unknown;
      sttAudioTurns?: unknown;
    };
    const owner = await resolveMemoryOwner(request);
    const chunks = parseTranscriptChunks(body.chunks ?? []);
    const sttAudioTurns = parsePostSessionSttAudioTurns(body.sttAudioTurns);
    const endedReason =
      typeof body.endedReason === "string" ? body.endedReason : "manual_end";

    const endStatus = await finalizeConversationEndForOwner({
      owner,
      conversationId,
      endedReason,
      chunks,
      liveUsage: body.liveUsage,
    });
    const { ctx } = await getCloudflareContext({ async: true });

    ctx.waitUntil(
      runConversationPostProcessForOwner({
        owner,
        conversationId,
        sttAudioTurns,
      }).catch((error) => {
        console.error(
          "Conversation post-process failed:",
          error instanceof Error ? error.message : "Unknown error",
        );
      }),
    );

    return Response.json(endStatus);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
