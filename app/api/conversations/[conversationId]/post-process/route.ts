import type { NextRequest } from "next/server";
import {
  memoryErrorResponse,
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
    const body = (await request.json().catch(() => ({}))) as {
      force?: unknown;
    };
    const owner = await resolveMemoryOwner(request);
    const postProcess = await runConversationPostProcessForOwner({
      owner,
      conversationId,
      force: body.force === true,
    });

    return Response.json({
      ok: true,
      postProcess,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
