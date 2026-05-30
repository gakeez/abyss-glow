import type { NextRequest } from "next/server";
import {
  getConversationFeedbackReportForOwner,
  memoryErrorResponse,
  resolveMemoryOwner,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const owner = await resolveMemoryOwner(request);
    const feedbackReport = await getConversationFeedbackReportForOwner({
      owner,
      conversationId,
    });

    return Response.json({
      ok: true,
      feedbackReport,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
