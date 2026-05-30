import { NextResponse, type NextRequest } from "next/server";
import {
  deleteSavedExpressionForOwner,
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    expressionId: string;
  }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { expressionId } = await context.params;
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("登录后才能保存表达。", 401);
    }

    const result = await deleteSavedExpressionForOwner({
      expressionId,
      owner,
    });

    return NextResponse.json(result);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
