import { describe, expect, it } from "vitest";
import type { ScenarioPracticeContext } from "./practice-plan";
import { buildPracticeShortReview } from "./practice-short-review";

const workMeetingContext: ScenarioPracticeContext = {
  mode: "scenario_preset",
  scenarioId: "work_meeting",
  profileChips: ["work"],
  selectedProfileChip: "work",
  selectionSource: "preset",
  currentStep: "open",
};

describe("buildPracticeShortReview", () => {
  it("follows the selected generic work meeting scenario", () => {
    const review = buildPracticeShortReview({
      practiceContext: workMeetingContext,
      transcriptText:
        "I think we can start from a small test.\nMaybe we can share it with the team first.",
    });

    expect(review.starRating).toBe(4);
    expect(review.instantEvaluation).toContain("会议");
    expect(review.instantEvaluation).not.toMatch(
      /seo|score|grade|level|得分|评分|等级|英语水平/i,
    );
  });

  it("uses conservative copy for custom pending scenes", () => {
    const review = buildPracticeShortReview({
      practiceContext: {
        mode: "custom_scene_pending",
        profileChips: ["work"],
        selectedProfileChip: "work",
        currentStep: "open",
      },
      transcriptText: "ACME client call.",
    });

    expect(review.starRating).toBe(3);
    expect(review.instantEvaluation).toContain("真实场景");
    expect(review.instantEvaluation).not.toContain("ACME");
  });

  it("keeps travel scenario context in the immediate evaluation", () => {
    const review = buildPracticeShortReview({
      practiceContext: {
        mode: "scenario_preset",
        scenarioId: "travel_service",
        profileChips: ["travel"],
        selectedProfileChip: "travel",
        selectionSource: "auto",
        currentStep: "open",
      },
      transcriptText:
        "Could you help me change my room?\nYes, I can wait here.\nThank you, I understand.\nCould you tell me when it is ready?",
    });

    expect(review.starRating).toBe(5);
    expect(review.instantEvaluation).toContain("旅行");
    expect(review.instantEvaluation).not.toMatch(/满分|优秀等级|英语水平/);
  });

  it("uses a low-pressure warmup rating for very thin transcript", () => {
    const review = buildPracticeShortReview({
      practiceContext: null,
      transcriptText: "",
    });

    expect(review.starRating).toBe(2);
    expect(review.instantEvaluation).toContain("热身");
  });
});
