import { NextResponse, type NextRequest } from "next/server";
import {
  getSignedInOwner,
  listConversationLearningReportsForOwner,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";

export async function GET(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("请先登录后再查看学习报告。", 401);
    }

    const reports = await listConversationLearningReportsForOwner({ owner });

    return NextResponse.json({
      ok: true,
      reports,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
