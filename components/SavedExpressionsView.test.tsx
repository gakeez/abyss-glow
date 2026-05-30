import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SavedExpressionsView } from "./SavedExpressionsView";

describe("SavedExpressionsView", () => {
  it("renders the empty state without course or gamified language", () => {
    const html = renderToStaticMarkup(
      createElement(SavedExpressionsView, { expressions: [] }),
    );

    expect(html).toContain("我的表达");
    expect(html).toContain("还没有保存表达");
    expect(html).toContain("查看学习报告");
    expect(html).toContain("回到练习");
    expect(html).not.toMatch(/词库|背诵|熟练度|打卡|XP|任务/);
  });

  it("renders saved expressions with practice and delete actions", () => {
    const html = renderToStaticMarkup(
      createElement(SavedExpressionsView, {
        expressions: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            createdAt: Date.UTC(2026, 4, 17),
            phrase: "Could I change rooms?",
            sourceConversationId: "conversation-1",
            sourceExpressionIndex: 0,
            sourcePracticeMode: "scenario_preset",
            sourceScenarioId: "travel_service",
            sourceScenarioLabel: "旅行沟通",
            updatedAt: Date.UTC(2026, 4, 17),
            usageZh: "礼貌提出换房请求时。",
          },
        ],
      }),
    );

    expect(html).toContain("Could I change rooms?");
    expect(html).toContain("礼貌提出换房请求时。");
    expect(html).toContain("来源：旅行沟通");
    expect(html).toContain("保存于");
    expect(html).toContain("练这句");
    expect(html).toContain("删除");
  });

  it("renders loading and error states", () => {
    expect(
      renderToStaticMarkup(
        createElement(SavedExpressionsView, {
          expressions: [],
          isLoading: true,
        }),
      ),
    ).toContain("正在读取我的表达");

    expect(
      renderToStaticMarkup(
        createElement(SavedExpressionsView, {
          errorText: "暂时无法读取我的表达。",
          expressions: [],
        }),
      ),
    ).toContain("稍后再来，或者先回去继续练。");
  });
});
