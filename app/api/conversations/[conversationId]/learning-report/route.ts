import type { NextRequest } from "next/server";
import {
  getConversationLearningReportForOwner,
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("请先登录后再查看学习报告。", 401);
    }

    const learningReport = await getConversationLearningReportForOwner({
      owner,
      conversationId,
    });

    return Response.json({
      ok: true,
      learningReport,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
