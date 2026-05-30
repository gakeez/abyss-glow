import { NextResponse, type NextRequest } from "next/server";
import {
  getSignedInOwner,
  listSavedExpressionsForOwner,
  listSavedExpressionsForReport,
  memoryErrorResponse,
  MemoryRequestError,
  saveReportExpressionForOwner,
} from "@/lib/memory";
import { SAVED_EXPRESSIONS_LIMIT } from "@/lib/saved-expressions";

type SaveExpressionBody = {
  conversationId?: unknown;
  expressionIndex?: unknown;
};

export async function GET(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("登录后才能保存表达。", 401);
    }

    const sourceConversationId = request.nextUrl.searchParams.get(
      "sourceConversationId",
    );
    const expressions = sourceConversationId
      ? await listSavedExpressionsForReport({
          conversationId: sourceConversationId,
          owner,
        })
      : await listSavedExpressionsForOwner({ owner });

    return NextResponse.json({
      ok: true,
      expressions,
      limit: SAVED_EXPRESSIONS_LIMIT,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("登录后才能保存表达。", 401);
    }

    const body = (await request.json().catch(() => null)) as
      | SaveExpressionBody
      | null;
    const conversationId =
      typeof body?.conversationId === "string" ? body.conversationId : "";
    const expressionIndex =
      typeof body?.expressionIndex === "number" ? body.expressionIndex : NaN;

    if (!conversationId.trim()) {
      throw new MemoryRequestError("conversationId is invalid.", 400);
    }

    const expression = await saveReportExpressionForOwner({
      conversationId,
      expressionIndex,
      owner,
    });

    return NextResponse.json({
      ok: true,
      expression,
      limit: SAVED_EXPRESSIONS_LIMIT,
    });
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
