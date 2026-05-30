import type { NextRequest } from "next/server";
import {
  memoryErrorResponse,
  parseTranscriptChunks,
  persistTranscriptChunksForOwner,
  resolveMemoryOwner,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const body = (await request.json()) as { chunks?: unknown };
    const owner = await resolveMemoryOwner(request);
    const chunks = parseTranscriptChunks(body.chunks);

    await persistTranscriptChunksForOwner(owner, conversationId, chunks);

    return Response.json({ ok: true });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
