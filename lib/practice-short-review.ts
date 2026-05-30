import type { ScenarioPracticeContext, ScenarioPresetId } from "./practice-plan";

export type PracticeStarRating = 1 | 2 | 3 | 4 | 5;

export type PracticeShortReview = {
  starRating: PracticeStarRating;
  instantEvaluation: string;
};

export function buildPracticeShortReview({
  practiceContext,
  transcriptText,
}: {
  nextPractice?: string | null;
  practiceContext?: ScenarioPracticeContext | null;
  transcriptText?: string | null;
}): PracticeShortReview {
  const signal = getTranscriptSignal(transcriptText);
  const starRating = getStarRating(signal);

  if (!practiceContext) {
    return {
      starRating,
      instantEvaluation: getGenericInstantEvaluation(starRating),
    };
  }

  if (practiceContext.mode === "custom_scene_pending") {
    return {
      starRating,
      instantEvaluation:
        starRating <= 2
          ? "这次先算热身，你已经开始把真实场景说出来了。"
          : "你这次把自己的真实场景说出来了，后面练起来会更贴近你要用的地方。",
    };
  }

  return {
    starRating,
    instantEvaluation: getScenarioInstantEvaluation(
      practiceContext.scenarioId,
      starRating,
    ),
  };
}

function getScenarioInstantEvaluation(
  scenarioId: ScenarioPresetId,
  starRating: PracticeStarRating,
) {
  if (starRating <= 2) {
    return "这次先算热身，开口这一步已经完成了。";
  }

  switch (scenarioId) {
    case "industry_event":
      return starRating >= 5
        ? "这次行业活动对话接得很自然，你有在顺着对方的话题往下聊。"
        : "这次行业活动开口已经接上了，意思清楚，也没有急着把话说满。";
    case "work_meeting":
      return starRating >= 5
        ? "这次会议表达挺稳，你能把观点往前推一点，也给对方留了继续接话的空间。"
        : "这次会议场景已经说出核心意思了，下一步只要再短一点会更顺。";
    case "job_interview":
      return starRating >= 5
        ? "这次面试回答接得不错，你没有停在一句答案，而是继续往具体内容走。"
        : "这次面试回答已经有方向了，先把意思说出来这一步很重要。";
    case "travel_service":
      return starRating >= 5
        ? "这次旅行沟通很顺，你能把需求说出来，也能继续接住对方的问题。"
        : "这次旅行场景已经开口了，需求表达是清楚的。";
    case "client_conversation":
      return starRating >= 5
        ? "这次客户沟通接得很稳，尤其是你愿意继续把想法说下去。"
        : "这次客户沟通的意思是清楚的，已经能把话题接起来。";
  }
}

function getGenericInstantEvaluation(starRating: PracticeStarRating) {
  if (starRating >= 5) {
    return "这次聊得挺顺，你能持续把意思接下去。";
  }

  if (starRating >= 4) {
    return "你这次已经把对话接起来了，意思很清楚。";
  }

  if (starRating >= 3) {
    return "刚才虽然不算长，但你已经开口把想法说出来了。";
  }

  return "这次先算热身，开口这一步已经完成了。";
}

function getStarRating({
  normalizedText,
  userTurnCount,
}: {
  normalizedText: string;
  userTurnCount: number;
}): PracticeStarRating {
  if (!normalizedText) {
    return 2;
  }

  if (userTurnCount >= 4 || normalizedText.length >= 180) {
    return 5;
  }

  if (userTurnCount >= 2 || normalizedText.length >= 60) {
    return 4;
  }

  if (normalizedText.length >= 12) {
    return 3;
  }

  return 2;
}

function getTranscriptSignal(value: unknown) {
  if (typeof value !== "string") {
    return {
      normalizedText: "",
      userTurnCount: 0,
    };
  }

  const lines = value
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const normalizedText = lines.join(" ");

  return {
    normalizedText,
    userTurnCount: lines.length,
  };
}
