import { NextResponse, type NextRequest } from "next/server";
import {
  attachGuestCookie,
  listSoftMemoriesForOwner,
  memoryErrorResponse,
  resolveMemoryOwner,
} from "@/lib/memory";

export async function GET(request: NextRequest) {
  try {
    const owner = await resolveMemoryOwner(request);
    const memories = await listSoftMemoriesForOwner(owner);
    const response = NextResponse.json({ memories });

    return attachGuestCookie(response, owner, request);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
