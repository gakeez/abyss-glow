import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  FeedbackReportModal,
  type FeedbackReportModalState,
} from "./FeedbackReportModal";

const shortReview = {
  starRating: 4 as const,
  instantEvaluation: "这次旅行沟通已经开口了，需求表达是清楚的。",
};

function renderModal(
  state: FeedbackReportModalState,
) {
  return renderToStaticMarkup(
    createElement(FeedbackReportModal, {
      onClose: vi.fn(),
      state,
    }),
  );
}

describe("FeedbackReportModal", () => {
  it("shows an immediate short review while detailed feedback is pending", () => {
    const html = renderModal({
      status: "loading",
      shortReview,
      suggestions: [],
    });

    expect(html).toContain("今天先到这里");
    expect(html).toContain("今天这段");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="今天这段 4 星"');
    expect(html).toContain("★");
    expect(html).toContain(shortReview.instantEvaluation);
    expect(html).toContain("学习报告还在整理");
    expect(html).toContain("还在整理学习报告");
    expect(html).toContain("完成");
    expect(html).not.toContain("查看学习报告");
    expect(html).not.toContain("带走一句");
    expect(html).not.toContain("更自然一点");
    expect(html).not.toContain("下次接着练");
    expect(html).not.toContain("自我介绍整理版");
  });

  it("keeps detailed feedback collapsed by default when the report is ready", () => {
    const html = renderModal({
      detailedReview: {
        lineEdits: [
          {
            userText: "I need room change.",
            betterText: "Could I change rooms?",
            explanationZh: "旅行服务场景里，这样更礼貌，也更容易被接住。",
          },
        ],
        whatWorked: "你这次先把需求说出来了。",
        whatWasRough: "中间有一点停顿，但不影响对方理解。",
        suggestedImprovement: "下次可以先用 Could I... 开头。",
        nextPractice: "下次练先说明需求，再确认下一步。",
      },
      reportUrl: "/reports/demo-conversation",
      shortReview,
      status: "ready",
      suggestions: [],
    });

    expect(html).toContain("学习报告好了");
    expect(html).toContain("查看学习报告");
    expect(html).toContain("/reports/demo-conversation");
    expect(html).toContain("完成");
    expect(html).not.toContain("Could I change rooms?");
    expect(html).not.toContain("自我介绍整理版");
    expect(html).not.toContain("可复用 networking 句型");
  });

  it("does not render detailed corrections inside the end modal", () => {
    const html = renderModal({
      detailedReview: {
        lineEdits: [
          {
            userText: "I need room change.",
            betterText: "Could I change rooms?",
            explanationZh: "这样说更自然，也保留了你的意思。",
          },
        ],
        nextPractice: "下次练先说明需求，再确认下一步。",
        listeningFollowup: "下次听到 available 这类关键词，先确认 yes or no。",
      },
      reportUrl: "/reports/demo-conversation",
      shortReview,
      status: "ready",
      suggestions: [],
    });

    expect(html).not.toContain("一句更自然");
    expect(html).not.toContain("Could I change rooms?");
    expect(html).not.toContain("下次听到 available");
  });
});
