import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LearningReportListView } from "./LearningReportListView";

describe("LearningReportListView", () => {
  it("renders the empty state without dashboard language", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportListView, { reports: [] }),
    );

    expect(html).toContain("学习报告");
    expect(html).toContain("报告页顶部栏");
    expect(html).toContain("回到练习");
    expect(html).toContain("还没有学习报告");
    expect(html).toContain("overflow-y-auto");
    expect(html.match(/abyss glow/g)).toHaveLength(1);
    expect(html).not.toContain("返回练习");
    expect(html).not.toContain("学习报告导航");
    expect(html).not.toMatch(/排行榜|能力等级|打卡|XP|成绩单/);
  });

  it("renders ready reports with stars and report links", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportListView, {
        reports: [
          {
            conversationId: "conversation-1",
            errorText: null,
            overallStars: 4,
            scenarioLabel: "客户沟通",
            status: "ready",
            summary: "这次客户沟通接得很稳。",
            updatedAt: 1_762_735_200_000,
          },
        ],
      }),
    );

    expect(html).toContain("客户沟通");
    expect(html).toContain("已整理");
    expect(html).toContain("查看报告");
    expect(html).toContain("/reports/conversation-1");
    expect(html).toContain('aria-label="今天这段 4 星"');
  });

  it("renders pending, skipped, and failed states clearly", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportListView, {
        reports: [
          {
            conversationId: "conversation-pending",
            errorText: null,
            overallStars: null,
            scenarioLabel: "旅行沟通",
            status: "pending",
            summary: "这次报告还在整理，稍后再来就能看到。",
            updatedAt: 1,
          },
          {
            conversationId: "conversation-skipped",
            errorText: null,
            overallStars: null,
            scenarioLabel: "练习对话",
            status: "skipped",
            summary: "这次可用内容太少，先不硬生成学习报告。",
            updatedAt: 2,
          },
          {
            conversationId: "conversation-failed",
            errorText: "failed",
            overallStars: null,
            scenarioLabel: "工作会议",
            status: "failed",
            summary: "这次学习报告没有生成成功。",
            updatedAt: 3,
          },
        ],
      }),
    );

    expect(html).toContain("正在整理");
    expect(html).toContain("内容太少");
    expect(html).toContain("整理失败");
    expect(html).toContain("查看状态");
    expect(html).not.toContain('aria-label="今天这段');
  });

  it("renders non-auth report errors in Chinese", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportListView, {
        errorText: "整理学习报告时遇到问题。",
        reports: [],
      }),
    );

    expect(html).toContain("暂时无法读取学习报告");
    expect(html).toContain("整理学习报告时遇到问题。");
    expect(html).not.toContain("Sign in is required");
    expect(html).not.toContain("请先登录后再查看学习报告。");
  });
});
