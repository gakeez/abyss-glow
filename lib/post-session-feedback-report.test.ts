import { describe, expect, it } from "vitest";
import {
  buildFeedbackReportTrend,
  buildFeedbackReportPrompt,
  isCoachReportV2,
  parseFeedbackReportResponse,
} from "./post-session-feedback-report";
import { SCENE_RESOLVER_SOURCE } from "./practice-plan";

const turns = [
  {
    sequence: 0,
    agentPromptText: "How can I help you today?",
    sttText: "I need room change.",
    liveText: "I need room change.",
  },
];

describe("post-session feedback report", () => {
  it("adds generic scenario context without SEO-only fields", () => {
    const prompt = buildFeedbackReportPrompt(turns, {
      mode: "scenario_preset",
      scenarioId: "travel_service",
      profileChips: ["travel"],
      selectedProfileChip: "travel",
      selectionSource: "auto",
      currentStep: "open",
      resolvedSceneSource: SCENE_RESOLVER_SOURCE,
      resolvedSceneLabelZh: "酒店换房",
      resolvedSceneSummaryZh: "用户在酒店说明房间太吵，并请求换房。",
      resolvedPartnerRole: "hotel front desk staff",
      resolvedUserGoalZh: "说明房间问题，并礼貌提出换房请求。",
    });

    expect(prompt).toContain("Scenario practice context");
    expect(prompt).toContain("travel service conversation");
    expect(prompt).toContain("Specific role-play scene");
    expect(prompt).toContain("酒店换房");
    expect(prompt).toContain('"schemaVersion": "coach_report_v2"');
    expect(prompt).toContain("sessionWin");
    expect(prompt).toContain("primaryFocus");
    expect(prompt).toContain("keyEpisodes");
    expect(prompt).toContain("takeawayExpressions");
    expect(prompt).toContain("nextMicroTask");
    expect(prompt).toContain("Do not return overallStars");
    expect(prompt).not.toContain('"overallStars":');
    expect(prompt).not.toContain('"dimensionRatings":');
    expect(prompt).not.toContain('"lineEdits":');
    expect(prompt).not.toContain('"nextDrill":');
    expect(prompt).toContain("gentle next attempt");
    expect(prompt).toContain("avoid blunt copy");
    expect(prompt).not.toContain("selfIntroDraft");
    expect(prompt).not.toContain("networkingPhrases");
    expect(prompt).not.toContain("SEO conference");
  });

  it("adds explicit saved-expression practice target context", () => {
    const prompt = buildFeedbackReportPrompt(turns, null, {
      source: "saved_expression",
      sourceScenarioLabel: "咖啡厅点单",
      targetExpression: "Could you help me with this?",
      usageZh: "在咖啡厅点单里请对方帮忙时。",
    });

    expect(prompt).toContain("Explicit practice target chosen by the user");
    expect(prompt).toContain("Could you help me with this?");
    expect(prompt).toContain("咖啡厅点单");
    expect(prompt).toContain("center the report on that target expression");
    expect(prompt).not.toMatch(/saved expression|sourceExpression|source_saved/i);
  });

  it("parses v2 coach reports and validates user-visible excerpts", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        schema_version: "coach_report_v2",
        turnAssessments: [
          {
            sequence: 0,
            status: "usable",
            semanticSource: "stt_primary",
            feedbackEligibility: "eligible",
            reason: "clear_expression_issue",
          },
        ],
        session_win: {
          title: "你已经把换房需求说出来了",
          detail_zh: "对方能听懂你想解决什么问题，这一点先保留。",
        },
        primary_focus: {
          title: "把直接要求换成自然请求",
          reason_zh: "在酒店服务场景里，这样更容易让对方接住。",
          target_expression: "Could I change rooms?",
        },
        key_episodes: [
          {
            kind: "improve",
            user_text: "I need room change.",
            better_text: "Could I change rooms?",
            explanation_zh: "这样更自然，也更礼貌。",
          },
          {
            kind: "improve",
            user_text: "I said a fake sentence.",
            better_text: "Could I ask for another room?",
            pattern: "说明问题 + 礼貌请求",
            explanation_zh: "这轮先把这个组合说顺。",
          },
          {
            kind: "pattern",
            pattern: "额外片段",
            explanation_zh: "这条应该被数量限制截掉。",
          },
        ],
        takeaway_expressions: [
          {
            phrase: "Could I change rooms?",
            usage_zh: "你要礼貌提出换房请求时。",
          },
          {
            phrase: "The room is too noisy.",
            usage_zh: "说明房间问题时。",
          },
          {
            phrase: "Is there another room available?",
            usage_zh: "确认是否有其他房间时。",
          },
          {
            phrase: "Could you help me?",
            usage_zh: "这条应该被数量限制截掉。",
          },
        ],
        next_micro_task: {
          title: "先说明问题，再提出请求",
          instruction_zh: "下一轮用两句话完成：问题是什么；你希望对方怎么帮你。",
          success_criteria: [
            "先说问题",
            "至少一次用 Could I ...?",
            "补一句你的具体偏好",
            "这条应该被数量限制截掉",
          ],
        },
      }),
      { expectedSequences: [0], sourceTurns: turns },
    );

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.overallStars).toBeUndefined();
    expect(report.dimensionRatings).toBeUndefined();
    expect(report.lineEdits).toBeUndefined();
    expect(report.sessionWin?.title).toBe("你已经把换房需求说出来了");
    expect(report.primaryFocus?.targetExpression).toBe("Could I change rooms?");
    expect(report.keyEpisodes).toEqual([
      {
        kind: "improve",
        userText: "I need room change.",
        userTextVerified: true,
        betterText: "Could I change rooms?",
        explanationZh: "这样更自然，也更礼貌。",
      },
      {
        kind: "pattern",
        betterText: "Could I ask for another room?",
        pattern: "说明问题 + 礼貌请求",
        explanationZh: "这轮先把这个组合说顺。",
      },
    ]);
    expect(report.safety).toEqual({
      matchedUserTextCount: 1,
      droppedUserTextCount: 1,
    });
    expect(report.takeawayExpressions).toHaveLength(3);
    expect(report.nextMicroTask?.successCriteria).toEqual([
      "先说问题",
      "至少一次用 Could I ...?",
      "补一句你的具体偏好",
    ]);
  });

  it("preserves persisted validated v2 excerpts but still downgrades injected excerpts", () => {
    const generatedReport = parseFeedbackReportResponse(
      JSON.stringify({
        schemaVersion: "coach_report_v2",
        keyEpisodes: [
          {
            kind: "improve",
            userText: "I need room change.",
            betterText: "Could I change rooms?",
            explanationZh: "这样更自然，也更礼貌。",
          },
          {
            kind: "improve",
            userText: "I said a fake sentence.",
            betterText: "Could I ask for another room?",
            pattern: "说明问题 + 礼貌请求",
            explanationZh: "这轮先把这个组合说顺。",
          },
        ],
        suggestions: [],
      }),
      { sourceTurns: turns },
    );

    const rereadReport = parseFeedbackReportResponse(
      JSON.stringify(generatedReport),
    );
    const injectedReport = parseFeedbackReportResponse(
      JSON.stringify({
        schemaVersion: "coach_report_v2",
        keyEpisodes: [
          {
            kind: "improve",
            userText: "I said a fake sentence.",
            betterText: "Could I ask for another room?",
            pattern: "说明问题 + 礼貌请求",
            explanationZh: "这轮先把这个组合说顺。",
          },
        ],
        suggestions: [],
      }),
    );

    expect(rereadReport.keyEpisodes?.[0]).toEqual({
      kind: "improve",
      userText: "I need room change.",
      userTextVerified: true,
      betterText: "Could I change rooms?",
      explanationZh: "这样更自然，也更礼貌。",
    });
    expect(rereadReport.keyEpisodes?.[1]).toEqual({
      kind: "pattern",
      betterText: "Could I ask for another room?",
      pattern: "说明问题 + 礼貌请求",
      explanationZh: "这轮先把这个组合说顺。",
    });
    expect(injectedReport.keyEpisodes?.[0]).toEqual({
      kind: "pattern",
      betterText: "Could I ask for another room?",
      pattern: "说明问题 + 礼貌请求",
      explanationZh: "这轮先把这个组合说顺。",
    });
  });

  it("adds a low-pressure micro-task fallback when v2 output omits it", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        schemaVersion: "coach_report_v2",
        sessionWin: {
          title: "你已经把需求说出来了",
          detailZh: "这次对方能听懂你的核心问题。",
        },
        primaryFocus: {
          title: "先把请求说得更自然",
          targetExpression: "Could I change rooms?",
        },
        takeawayExpressions: [
          {
            phrase: "Could I change rooms?",
            usageZh: "礼貌提出换房请求时。",
          },
        ],
      }),
      { sourceTurns: turns },
    );

    expect(report.nextMicroTask).toEqual({
      title: "先把请求说得更自然",
      instructionZh:
        "下一轮先把这句说顺，再放进一个真实场景里：Could I change rooms?",
      successCriteria: [
        "完整说出目标表达",
        "补一句你的具体场景",
        "保持 30-90 秒内完成",
      ],
    });
  });

  it("keeps malformed model output on the v2 report surface when transcript signal is usable", () => {
    const report = parseFeedbackReportResponse("{bad json", {
      expectedSequences: [0, 1],
      sourceTurns: [
        ...turns,
        {
          sequence: 1,
          agentPromptText: "What kind of room would you prefer?",
          sttText: "Could I change to another room?",
          liveText: "Could I change to another room?",
        },
      ],
      practiceContext: {
        mode: "scenario_preset",
        scenarioId: "travel_service",
        profileChips: ["travel"],
        selectedProfileChip: "travel",
        selectionSource: "auto",
        currentStep: "open",
      },
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.overallStars).toBeUndefined();
    expect(report.dimensionRatings).toBeUndefined();
    expect(report.lineEdits).toBeUndefined();
    expect(report.sessionWin?.title).toBe("你已经把这一轮接住了");
    expect(report.primaryFocus).toEqual({
      title: "先说清你要找什么，再请对方帮忙",
      reasonZh: "旅行服务场景变化很多，先把需求说清，对方才知道怎么帮你。",
      targetExpression: "Could you help me find...?",
    });
    expect(report.takeawayExpressions?.map((item) => item.phrase)).toEqual([
      "Could you help me find...?",
      "Where should I go next?",
      "Could you check this for me?",
    ]);
    expect(report.nextMicroTask?.title).toBe("先说清你要找什么，再请对方帮忙");
  });

  it("uses saved-expression practice target for thin fallback reports", () => {
    const report = parseFeedbackReportResponse("{bad json", {
      expectedSequences: [1],
      sourceTurns: [
        {
          sequence: 1,
          agentPromptText:
            "这轮先带上这句：Could you help me with this? 我来接你的下一句。",
          sttText: "Could you help me with this?",
          liveText: "Could you help me with this?",
        },
      ],
      practiceTarget: {
        source: "saved_expression",
        sourceScenarioLabel: "咖啡厅点单",
        targetExpression: "Could you help me with this?",
        usageZh: "在咖啡厅点单里请对方帮忙时。",
      },
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.sessionWin).toEqual({
      title: "你已经把保存的句子带回对话了",
      detailZh:
        "这轮目标是 Could you help me with this?。你已经把它带回来了，下一步要先说清 this 指的是哪件事。",
    });
    expect(report.primaryFocus).toEqual({
      title: "先把 this 指的事情说出来",
      reasonZh:
        "咖啡厅点单里，this 前面要先有一个具体需求，对方才知道要帮哪件事。",
      targetExpression:
        "I would like to order a latte. Could you help me with this?",
    });
    expect(report.takeawayExpressions).toEqual([
      {
        phrase: "Could you help me with this?",
        usageZh: "在咖啡厅点单里请对方帮忙时。",
      },
      {
        phrase: "I would like to order a latte.",
        usageZh: "在咖啡厅点单里先说明具体需求时。",
      },
      {
        phrase: "What should I do next?",
        usageZh: "在咖啡厅点单里确认下一步时。",
      },
    ]);
    expect(report.nextMicroTask).toEqual({
      title: "先说具体需求，再接目标句",
      instructionZh:
        "下一轮用两句话完成：I would like to order a latte. Could you help me with this? 先说清具体事情，再接目标句。",
      successCriteria: [
        "先说一个具体需求",
        "接上 Could you help me with this?",
        "保持 30-90 秒内完成",
      ],
    });
  });

  it("pulls generic valid v2 reports back to the saved-expression target", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        schemaVersion: "coach_report_v2",
        turnAssessments: [
          {
            sequence: 1,
            status: "usable",
            semanticSource: "stt_primary",
            feedbackEligibility: "ineligible",
            reason: "short_but_usable",
          },
        ],
        sessionWin: {
          title: "你已经把这一轮接住了",
          detailZh: "这次有几句可用英文。",
        },
        primaryFocus: {
          title: "先把一句完整英文说稳",
          reasonZh: "下一轮先抓一个最小表达动作。",
        },
        nextMicroTask: {
          title: "先把一句完整英文说稳",
          instructionZh: "下一轮先用一句目标语言开口，再补一句需求。",
          successCriteria: ["先用目标语言开口", "只练一个表达动作"],
        },
      }),
      {
        expectedSequences: [1],
        sourceTurns: [
          {
            sequence: 1,
            agentPromptText:
              "这轮先带上这句：Could you help me with this? 我来接你的下一句。",
            sttText: "Okay.",
            liveText: "Okay.",
          },
        ],
        practiceTarget: {
          source: "saved_expression",
          sourceScenarioLabel: "咖啡厅点单",
          targetExpression: "Could you help me with this?",
          usageZh: "在咖啡厅点单里请对方帮忙时。",
        },
      },
    );

    expect(report.sessionWin?.title).toBe("你已经把保存的句子带回对话了");
    expect(report.primaryFocus).toEqual({
      title: "先把 this 指的事情说出来",
      reasonZh:
        "咖啡厅点单里，this 前面要先有一个具体需求，对方才知道要帮哪件事。",
      targetExpression:
        "I would like to order a latte. Could you help me with this?",
    });
    expect(report.takeawayExpressions?.[0]).toEqual({
      phrase: "Could you help me with this?",
      usageZh: "在咖啡厅点单里请对方帮忙时。",
    });
    expect(report.takeawayExpressions?.map((item) => item.phrase)).toEqual([
      "Could you help me with this?",
      "I would like to order a latte.",
      "What should I do next?",
    ]);
    expect(report.nextMicroTask?.instructionZh).toContain(
      "I would like to order a latte. Could you help me with this?",
    );
  });

  it("keeps travel fallback aligned to resolved airport boarding context", () => {
    const report = parseFeedbackReportResponse("{bad json", {
      expectedSequences: [1, 3, 5],
      sourceTurns: [
        {
          sequence: 1,
          agentPromptText:
            "Sure, sounds good. So, welcome to the airport. Do you need any help finding your gate?",
          sttText: "换一个登机的话题吧。",
          liveText: "换一个登机的话题吧。",
        },
        {
          sequence: 3,
          agentPromptText:
            "Sure, sounds good. So, welcome to the airport. Do you need any help finding your gate?",
          sttText: "Where is my gay?",
          liveText: "Where is my gate?",
        },
        {
          sequence: 5,
          agentPromptText: "Hmm, what's your flight number? I can check for you.",
          sttText: "My flight number is 1025.",
          liveText: "My flight number is 1025.",
        },
      ],
      practiceContext: {
        mode: "scenario_preset",
        scenarioId: "travel_service",
        profileChips: ["travel"],
        selectedProfileChip: "travel",
        selectionSource: "auto",
        currentStep: "open",
        resolvedSceneSource: SCENE_RESOLVER_SOURCE,
        resolvedSceneLabelZh: "机场登机咨询",
        resolvedSceneSummaryZh: "用户在机场询问登机口，并确认航班信息。",
        resolvedPartnerRole: "airport staff",
        resolvedUserGoalZh: "问清登机口和下一步。",
      },
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.primaryFocus).toEqual({
      title: "先把具体需求说清楚，再确认下一步",
      reasonZh: "机场登机咨询里，对方需要先听懂你要什么，再确认下一步。",
      targetExpression: "I would like to... Could you help me with this?",
    });
    expect(report.takeawayExpressions?.map((item) => item.phrase)).toEqual([
      "I would like to...",
      "Could you help me with this?",
      "What should I do next?",
    ]);
    expect(report.nextMicroTask?.instructionZh).toContain("I would like to...");
    expect(report.nextMicroTask?.instructionZh).not.toContain("room");
  });

  it("uses resolved cafe context instead of travel option prompt keywords", () => {
    const report = parseFeedbackReportResponse("{bad json", {
      expectedSequences: [1, 3, 5, 7],
      sourceTurns: [
        {
          sequence: 1,
          agentPromptText:
            "上次好像没定具体场景，你想模拟酒店、咖啡厅，还是机场服务?",
          sttText: "咖 啡 廳 吧。",
          liveText: "咖啡厅吧。",
        },
        {
          sequence: 3,
          agentPromptText:
            "Sure, sounds good. Welcome to the cafe. What can I get for you today?",
          sttText: "I want a latte.",
          liveText: "I want a latte.",
        },
        {
          sequence: 5,
          agentPromptText:
            "Something sweet? We have fresh pastries like croissants and muffins.",
          sttText: "I want some chocolate cake.",
          liveText: "I want some chocolate cake.",
        },
        {
          sequence: 7,
          agentPromptText:
            "Got it, a latte and chocolate cake. That will be twelve dollars.",
          sttText: "For here.",
          liveText: "For here.",
        },
      ],
      practiceContext: {
        mode: "scenario_preset",
        scenarioId: "travel_service",
        profileChips: ["travel"],
        selectedProfileChip: "travel",
        selectionSource: "auto",
        currentStep: "open",
        resolvedSceneSource: SCENE_RESOLVER_SOURCE,
        resolvedSceneLabelZh: "咖啡厅点单",
        resolvedSceneSummaryZh: "用户在咖啡厅点拿铁和巧克力蛋糕，并确认堂食。",
        resolvedPartnerRole: "cafe staff",
        resolvedUserGoalZh: "点清楚饮品和甜点，并确认堂食。",
      },
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.primaryFocus).toEqual({
      title: "先把具体需求说清楚，再确认下一步",
      reasonZh: "咖啡厅点单里，对方需要先听懂你要什么，再确认下一步。",
      targetExpression: "I would like to... Could you help me with this?",
    });
    expect(report.takeawayExpressions?.map((item) => item.phrase)).toEqual([
      "I would like to...",
      "Could you help me with this?",
      "What should I do next?",
    ]);
    expect(report.nextMicroTask?.instructionZh).toContain("I would like to...");
    expect(report.nextMicroTask?.instructionZh).not.toContain("gate");
    expect(report.nextMicroTask?.instructionZh).not.toContain("flight");
  });

  it("keeps very thin generated reports on the v2 report surface", () => {
    const report = parseFeedbackReportResponse("{bad json", {
      expectedSequences: [0],
      sourceTurns: [
        {
          sequence: 0,
          agentPromptText: "How can I help you?",
          sttText: "Change room.",
          liveText: "Change room.",
        },
      ],
      practiceContext: {
        mode: "scenario_preset",
        scenarioId: "travel_service",
        profileChips: [],
        selectionSource: "auto",
        currentStep: "open",
      },
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.overallStars).toBeUndefined();
    expect(report.dimensionRatings).toBeUndefined();
    expect(report.nextPractice).toBeUndefined();
    expect(report.sessionWin?.title).toBe("你已经把这一轮接住了");
    expect(report.nextMicroTask?.title).toBe("先说清你要找什么，再请对方帮忙");
  });

  it("parses generic expression polishing and normalizes turn assessments", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        schemaVersion: "feedback_alignment_v1",
        turnAssessments: [
          {
            sequence: 0,
            status: "usable",
            semanticSource: "stt_primary",
            feedbackEligibility: "eligible",
            reason: "clear_expression_issue",
          },
        ],
        overallStars: 4,
        dimensionRatings: {
          fluency: { stars: 3, summary: "有一点停顿，但能继续说。" },
          accuracy: { stars: 3, summary: "有一个名词用法需要调整。" },
          scenarioFit: { stars: 4, summary: "需求和旅行场景贴合。" },
          interaction: { stars: 4, summary: "能接住对方的问题。" },
        },
        coachSummary: "这次表达清楚，但名词搭配可以更自然。",
        strengths: ["你先把换房需求说出来了。"],
        improvementAreas: ["room change 这个说法不够自然。"],
        suggestions: [
          {
            category: "wording",
            user_text: "I need room change.",
            better_text: "Could I change rooms?",
            explanation_zh: "这样说更自然，也更礼貌。",
          },
        ],
        lineEdits: [
          {
            user_text: "I need room change.",
            better_text: "Could I change rooms?",
            explanation_zh: "旅行服务场景里，这样更容易被接住。",
          },
        ],
        whatWorked: "你这次先把需求说出来了。",
        whatWasRough: "有一处可以更短一点。",
        suggestedImprovement: "下次可以先说 Could I change rooms?",
        nextDrill: "下次练三遍 Could I change rooms?",
        nextPractice: "下次先说明需求，再确认下一步。",
      }),
      { expectedSequences: [0] },
    );

    expect(report.suggestions).toEqual([
      {
        category: "wording",
        userText: "I need room change.",
        betterText: "Could I change rooms?",
        explanationZh: "这样说更自然，也更礼貌。",
      },
    ]);
    expect(report.lineEdits).toEqual([
      {
        userText: "I need room change.",
        betterText: "Could I change rooms?",
        explanationZh: "旅行服务场景里，这样更容易被接住。",
      },
    ]);
    expect(report.nextPractice).toBe("下次先说明需求，再确认下一步。");
    expect(report.overallStars).toBe(4);
    expect(report.dimensionRatings?.fluency).toEqual({
      stars: 3,
      summary: "有一点停顿，但能继续说。",
    });
    expect(report.coachSummary).toBe("这次表达清楚，但名词搭配可以更自然。");
    expect(report.strengths).toEqual(["你先把换房需求说出来了。"]);
    expect(report.improvementAreas).toEqual(["room change 这个说法不够自然。"]);
    expect(report.whatWorked).toBe("你这次先把需求说出来了。");
    expect(report.whatWasRough).toBe("有一处可以更短一点。");
    expect(report.suggestedImprovement).toBe(
      "下次可以先说 Could I change rooms?",
    );
    expect(report.nextDrill).toBe("下次练三遍 Could I change rooms?");
    expect(report.turnAssessments).toEqual([
      {
        sequence: 0,
        status: "usable",
        semanticSource: "stt_primary",
        feedbackEligibility: "eligible",
        reason: "clear_expression_issue",
      },
    ]);
  });

  it("adds conservative scenario next practice fallback on invalid JSON", () => {
    const report = parseFeedbackReportResponse("not json", {
      expectedSequences: [0],
      practiceContext: {
        mode: "custom_scene_pending",
        profileChips: ["work"],
        selectedProfileChip: "work",
        currentStep: "open",
      },
      sourceTurns: turns,
    });

    expect(isCoachReportV2(report)).toBe(true);
    expect(report.nextPractice).toBeUndefined();
    expect(report.primaryFocus?.title).toBe("先把场景和需求说成一句英文");
    expect(report.nextMicroTask?.instructionZh).toContain(
      "I want to practice a situation where...",
    );
    expect(JSON.stringify(report)).not.toMatch(/selfIntroDraft|networkingPhrases/);
  });

  it("keeps session scoring but filters unsafe coaching copy", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        overallStars: 4,
        suggestions: [],
        coachSummary: "这次对话可以给 4 星，需求表达清楚。",
        listeningFollowup: "你太差了，听力没救。",
      }),
    );

    expect(report.overallStars).toBe(4);
    expect(report.coachSummary).toBe("这次对话可以给 4 星，需求表达清楚。");
    expect(report.listeningFollowup).toBeUndefined();
  });

  it("filters rankings and false permanent ability labels", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        suggestions: [],
        whatWorked: "这次对话是 4 星，客户沟通方向清楚。",
        whatWasRough: "你的英语水平是 4 星。",
        suggestedImprovement: "下次先试一句 Could I change rooms?",
      }),
    );

    expect(report.whatWorked).toBe("这次对话是 4 星，客户沟通方向清楚。");
    expect(report.whatWasRough).toBeUndefined();
    expect(report.suggestedImprovement).toBe(
      "下次先试一句 Could I change rooms?",
    );
  });

  it("keeps direct correction copy and filters insulting line edits", () => {
    const report = parseFeedbackReportResponse(
      JSON.stringify({
        suggestions: [
          {
            category: "wording",
            user_text: "I need room change.",
            better_text: "Could I change rooms?",
            explanation_zh: "这句话可以更自然，room change 需要改成 change rooms。",
          },
        ],
        lineEdits: [
          {
            user_text: "I need room change.",
            better_text: "Could I change rooms?",
            explanation_zh: "这个表达太差劲了。",
          },
        ],
      }),
    );

    expect(report.suggestions).toEqual([
      {
        category: "wording",
        userText: "I need room change.",
        betterText: "Could I change rooms?",
        explanationZh: "这句话可以更自然，room change 需要改成 change rooms。",
      },
    ]);
    expect(report.lineEdits).toBeUndefined();
  });

  it("computes a simple recent learning trend", () => {
    const trend = buildFeedbackReportTrend([
      {
        conversationId: "c3",
        report: { overallStars: 5, suggestions: [] },
        updatedAt: 300,
      },
      {
        conversationId: "c2",
        report: { overallStars: 3, suggestions: [] },
        updatedAt: 200,
      },
      {
        conversationId: "c1",
        report: { overallStars: 3, suggestions: [] },
        updatedAt: 100,
      },
    ]);

    expect(trend.reportCount).toBe(3);
    expect(trend.latestStars).toBe(5);
    expect(trend.averageStars).toBe(3.7);
    expect(trend.direction).toBe("up");
  });
});
