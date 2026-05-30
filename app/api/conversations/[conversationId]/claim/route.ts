import type { NextRequest } from "next/server";
import {
  claimGuestConversationForSignedInUser,
  memoryErrorResponse,
} from "@/lib/memory";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { conversationId } = await context.params;
    const result = await claimGuestConversationForSignedInUser(request, conversationId);

    return Response.json(result);
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
