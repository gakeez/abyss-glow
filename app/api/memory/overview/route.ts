import { NextResponse, type NextRequest } from "next/server";
import {
  getMemoryOverviewForOwner,
  getSignedInOwner,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";

export async function GET(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("Sign in is required.", 401);
    }

    const overview = await getMemoryOverviewForOwner(owner);
    return NextResponse.json(overview);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
