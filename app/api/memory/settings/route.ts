import { NextResponse, type NextRequest } from "next/server";
import {
  attachGuestCookie,
  getMemorySettingsForOwner,
  memoryErrorResponse,
  MemoryRequestError,
  resolveMemoryOwner,
  updateMemorySettingsForOwner,
} from "@/lib/memory";

export async function GET(request: NextRequest) {
  try {
    const owner = await resolveMemoryOwner(request);
    const settings = await getMemorySettingsForOwner(owner);
    const response = NextResponse.json(settings);

    return attachGuestCookie(response, owner, request);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      memoryEnabled?: unknown;
    };

    if (typeof body.memoryEnabled !== "boolean") {
      throw new MemoryRequestError("memoryEnabled must be a boolean.", 400);
    }

    const owner = await resolveMemoryOwner(request);
    const settings = await updateMemorySettingsForOwner(
      owner,
      body.memoryEnabled,
    );
    const response = NextResponse.json(settings);

    return attachGuestCookie(response, owner, request);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
