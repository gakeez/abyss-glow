import { NextResponse, type NextRequest } from "next/server";
import {
  deleteUserFactForOwner,
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    factKey: string;
  }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("Sign in is required.", 401);
    }

    const { factKey } = await context.params;
    const factValue = request.nextUrl.searchParams.get("value") ?? undefined;
    const result = await deleteUserFactForOwner(owner, factKey, factValue);

    return NextResponse.json(result);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
