import { NextResponse, type NextRequest } from "next/server";
import {
  attachGuestCookie,
  deleteSoftMemoryForOwner,
  memoryErrorResponse,
  resolveMemoryOwner,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    memoryId: string;
  }>;
};

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { memoryId } = await context.params;
    const owner = await resolveMemoryOwner(request);
    const result = await deleteSoftMemoryForOwner(owner, memoryId);
    const response = NextResponse.json(result);

    return attachGuestCookie(response, owner, request);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
