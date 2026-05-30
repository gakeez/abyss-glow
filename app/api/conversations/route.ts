import { NextResponse, type NextRequest } from "next/server";
import {
  createMemoryConversation,
  getSignedInOwner,
  isStyleVariant,
  memoryErrorResponse,
  MemoryRequestError,
} from "@/lib/memory";
import { parseScenarioPracticeContext } from "@/lib/practice-plan";
import { parseReportPracticeSeed } from "@/lib/report-practice-seed";

export async function POST(request: NextRequest) {
  try {
    const owner = await getSignedInOwner(request);

    if (!owner) {
      throw new MemoryRequestError("请先登录后再开始对话。", 401);
    }

    const body = (await request.json()) as {
      practiceContext?: unknown;
      practiceTarget?: unknown;
      style?: unknown;
    };

    if (!isStyleVariant(body.style)) {
      throw new MemoryRequestError("style must be chill, witty, or warm.", 400);
    }

    const practiceContext =
      body.practiceContext === undefined
        ? null
        : parseScenarioPracticeContext(body.practiceContext);

    if (body.practiceContext !== undefined && !practiceContext) {
      throw new MemoryRequestError("practiceContext is invalid.", 400);
    }

    const practiceTarget =
      body.practiceTarget === undefined
        ? null
        : parseReportPracticeSeed(body.practiceTarget);

    if (body.practiceTarget !== undefined && !practiceTarget) {
      throw new MemoryRequestError("practiceTarget is invalid.", 400);
    }

    const conversation = await createMemoryConversation(
      owner,
      body.style,
      practiceContext ?? undefined,
      practiceTarget ?? undefined,
    );
    const response = NextResponse.json({
      conversationId: conversation.conversationId,
      ownerKind: owner.kind,
      previousFacts: conversation.previousFacts,
      previousSoftMemories: conversation.previousSoftMemories,
      previousRecastErrorPatterns: conversation.previousRecastErrorPatterns,
      previousStyleAdaptationSignals:
        conversation.previousStyleAdaptationSignals ?? [],
      previousSummary: conversation.previousSummary,
      previousScenarioContext: conversation.previousScenarioContext,
    });

    return response;
  } catch (error) {
    return memoryErrorResponse(error);
  }
}
