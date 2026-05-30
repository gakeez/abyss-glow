import type { NextRequest } from "next/server";
import {
  memoryErrorResponse,
  MemoryRequestError,
  resolveMemoryOwner,
  updateConversationScenarioContextForOwner,
} from "@/lib/memory";
import { parseScenarioPracticeContext } from "@/lib/practice-plan";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const body = (await request.json()) as { practiceContext?: unknown };
    const practiceContext = parseScenarioPracticeContext(body.practiceContext);

    if (!practiceContext) {
      throw new MemoryRequestError("practiceContext is invalid.", 400);
    }

    const owner = await resolveMemoryOwner(request);
    await updateConversationScenarioContextForOwner(
      owner,
      conversationId,
      practiceContext,
    );

    return Response.json({ ok: true, practiceContext });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
