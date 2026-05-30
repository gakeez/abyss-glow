import { describe, expect, it } from "vitest";
import {
  buildConversationSceneResolverPrompt,
  parseConversationSceneResolverResponse,
} from "./conversation-scene-resolver";
import { SCENE_RESOLVER_SOURCE } from "./practice-plan";

const practiceContext = {
  mode: "scenario_preset" as const,
  scenarioId: "travel_service" as const,
  profileChips: ["travel" as const],
  selectedProfileChip: "travel" as const,
  selectionSource: "auto" as const,
  currentStep: "open" as const,
};

describe("conversation scene resolver", () => {
  it("builds a prompt that prefers the user's actual scene over option keywords", () => {
    const prompt = buildConversationSceneResolverPrompt(
      [
        {
          sequence: 1,
          agentPromptText: "你想模拟酒店、咖啡厅，还是机场服务?",
          sttText: "咖啡厅吧。",
          liveText: "咖啡厅吧。",
        },
        {
          sequence: 3,
          agentPromptText: "Welcome to the cafe. What can I get for you?",
          sttText: "I want a latte.",
          liveText: "I want a latte.",
        },
      ],
      practiceContext,
    );

    expect(prompt).toContain("User turns are the strongest signal");
    expect(prompt).toContain("do not choose from the option list by keyword");
    expect(prompt).toContain("咖啡厅吧");
    expect(prompt).toContain("酒店、咖啡厅，还是机场服务");
  });

  it("parses a safe resolved concrete scene", () => {
    expect(
      parseConversationSceneResolverResponse(
        JSON.stringify({
          status: "resolved",
          sceneLabelZh: "咖啡厅点单",
          sceneSummaryZh: "用户在咖啡厅点拿铁和巧克力蛋糕，并确认堂食。",
          partnerRole: "cafe staff",
          userGoalZh: "点清楚想要的饮品和甜点。",
          reason: "user chose cafe and practiced ordering",
        }),
      ),
    ).toEqual({
      status: "resolved",
      resolvedScene: {
        resolvedSceneSource: SCENE_RESOLVER_SOURCE,
        resolvedSceneLabelZh: "咖啡厅点单",
        resolvedSceneSummaryZh: "用户在咖啡厅点拿铁和巧克力蛋糕，并确认堂食。",
        resolvedPartnerRole: "cafe staff",
        resolvedUserGoalZh: "点清楚想要的饮品和甜点。",
      },
    });
  });

  it("treats unresolved or unsafe output as unresolved", () => {
    expect(
      parseConversationSceneResolverResponse(
        JSON.stringify({
          status: "unresolved",
          reason: "not enough signal",
        }),
      ),
    ).toEqual({
      status: "unresolved",
      reason: "not enough signal",
    });

    expect(
      parseConversationSceneResolverResponse(
        JSON.stringify({
          status: "resolved",
          sceneLabelZh: "机场登机 source from memory",
          sceneSummaryZh: "用户在机场询问登机口。",
          partnerRole: "airport staff",
          userGoalZh: "找到登机口。",
        }),
      ),
    ).toEqual({
      status: "unresolved",
      reason: "missing_or_unsafe_fields",
    });

    expect(
      parseConversationSceneResolverResponse(
        "```json\n{\"status\":\"resolved\",\"sceneLabelZh\":\"机场登机\",\"sceneSummaryZh\":\"用户提供护照号码并询问信息。\",\"partnerRole\":\"airport staff\",\"userGoalZh\":\"确认登机口。\"}\n```",
      ),
    ).toEqual({
      status: "unresolved",
      reason: "missing_or_unsafe_fields",
    });
  });
});
