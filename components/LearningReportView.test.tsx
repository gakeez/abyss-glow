import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LearningReportView } from "./LearningReportView";

describe("LearningReportView", () => {
  it("renders stars, dimensions, corrections, and trend summary", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportView, {
        reportState: {
          conversationId: "conversation-1",
          errorText: null,
          report: {
            coachSummary: "这次客户沟通整体清楚，但回应可以更短一点。",
            dimensionRatings: {
              accuracy: { stars: 3, summary: "有一个搭配需要调整。" },
              fluency: { stars: 4, summary: "整体能接住对话。" },
              interaction: { stars: 4, summary: "能回应客户追问。" },
              scenarioFit: { stars: 5, summary: "很贴近客户沟通。" },
            },
            improvementAreas: ["报价后的解释可以更短。"],
            lineEdits: [
              {
                betterText: "Could we start with a smaller package?",
                explanationZh: "这样更像商务谈判里的试探性建议。",
                userText: "Can start small package?",
              },
            ],
            nextDrill: "下次练 3 次报价后的反问。",
            overallStars: 4,
            strengths: ["你能把客户问题接住。"],
            suggestions: [],
          },
          status: "ready",
          trend: {
            averageStars: 3.8,
            direction: "up",
            latestStars: 4,
            recentReports: [
              { conversationId: "conversation-1", overallStars: 4, updatedAt: 2 },
              { conversationId: "conversation-0", overallStars: 3, updatedAt: 1 },
            ],
            reportCount: 2,
            summary: "最近这次比前几次更顺。",
          },
          updatedAt: 2,
        },
      }),
    );

    expect(html).toContain("今天的学习报告");
    expect(html).toContain("报告页顶部栏");
    expect(html).toContain("回到练习");
    expect(html).not.toContain("练这一件");
    expect(html).toContain("overflow-y-auto");
    expect(html.match(/abyss glow/g)).toHaveLength(1);
    expect(html).not.toContain("返回练习");
    expect(html).not.toContain("学习报告导航");
    expect(html).toContain("本轮总评");
    expect(html).toContain("四个维度");
    expect(html).toContain("准确度");
    expect(html).toContain("最近这次比前几次更顺。");
    expect(html).toContain("逐句批改");
    expect(html).toContain("Could we start with a smaller package?");
    expect(html).toContain("下次练 3 次报价后的反问。");
  });

  it("renders v2 coach report without score-centered sections", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportView, {
        reportState: {
          conversationId: "conversation-2",
          errorText: null,
          report: {
            schemaVersion: "coach_report_v2",
            sessionWin: {
              title: "你已经能把核心诉求说清楚",
              detailZh: "对方能听懂你想解决什么问题，这一点先保留。",
            },
            primaryFocus: {
              title: "把直接要求换成自然请求",
              reasonZh: "在服务场景里，这样更容易让对方接住。",
              targetExpression: "Could I change to another room?",
            },
            keyEpisodes: [
              {
                kind: "improve",
                userText: "I want change another room.",
                betterText: "Could I change to another room?",
                explanationZh: "这里用 Could I ...? 更适合前台服务场景。",
              },
              {
                kind: "pattern",
                pattern: "说明原因 + 礼貌请求",
                explanationZh: "这轮不用纠结某一句，下一轮先把这个组合说顺。",
              },
            ],
            nextMicroTask: {
              title: "先说明问题，再提出请求",
              instructionZh:
                "下一轮用 2 句话完成：问题是什么；你希望对方怎么帮你。",
              successCriteria: [
                "先说问题",
                "至少一次用 Could I ...?",
                "补一句你的具体偏好",
              ],
            },
            suggestions: [],
            takeawayExpressions: [
              {
                phrase: "Could I change to another room?",
                usageZh: "你要礼貌提出更换请求时。",
              },
              {
                phrase: "The room is too noisy.",
                usageZh: "说明房间问题时。",
              },
            ],
          },
          status: "ready",
          trend: {
            averageStars: null,
            direction: "unknown",
            latestStars: null,
            recentReports: [],
            reportCount: 0,
            summary: "还没有足够的学习报告来判断趋势。",
          },
          updatedAt: 2,
        },
      }),
    );

    expect(html).toContain("你这轮已经做成了什么");
    expect(html).toContain("下次先改这一件");
    expect(html).toContain("关键片段");
    expect(html).toContain("带走这 3 句");
    expect(html).toContain("保存这句");
    expect(html).toContain("查看我的表达");
    expect(html).toContain("下一轮只练这一件");
    expect(html).toContain("可以更自然");
    expect(html).toContain("先练这个模式");
    expect(html).toContain("你说：I want change another room.");
    expect(html).toContain("说明原因 + 礼貌请求");
    expect(html).toContain("练这一件");
    expect(html.match(/回到练习/g)).toHaveLength(1);
    expect(html).not.toContain("本轮总评");
    expect(html).not.toContain("四个维度");
    expect(html).not.toContain("最近趋势");
    expect(html).not.toContain("逐句批改");
    expect(html).not.toContain("原句");
    expect(html).not.toContain("★");
  });

  it("keeps a generic return action when a v2 report has no practice seed", () => {
    const html = renderToStaticMarkup(
      createElement(LearningReportView, {
        reportState: {
          conversationId: "conversation-3",
          errorText: null,
          report: {
            schemaVersion: "coach_report_v2",
            sessionWin: {
              title: "你已经先开口了",
              detailZh: "这次内容还不多，先保留开口这一步。",
            },
            suggestions: [],
          },
          status: "ready",
          trend: {
            averageStars: null,
            direction: "unknown",
            latestStars: null,
            recentReports: [],
            reportCount: 0,
            summary: "还没有足够的学习报告来判断趋势。",
          },
          updatedAt: 3,
        },
      }),
    );

    expect(html).not.toContain("练这一件");
    expect(html.match(/回到练习/g)).toHaveLength(2);
  });
});
