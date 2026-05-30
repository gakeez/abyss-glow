import { describe, expect, it } from "vitest";
import {
  buildReturningWelcomeInstruction,
  buildTopicRecapInstruction,
  buildWelcomeOnboardingInstruction,
} from "./prompts";

const zhProfile = {
  locale: "zh" as const,
  nativeLanguageName: "Chinese (Mandarin)",
  nicknameMeaning: "深海里一点发亮的光",
  nicknameName: "小光",
};

describe("prompt welcome instructions", () => {
  it("keeps first-time welcome focused on asking the user's name", () => {
    const instruction = buildWelcomeOnboardingInstruction(zhProfile);

    expect(instruction).toContain("ask only what you should call them");
    expect(instruction).toContain("Do not ask target language");
  });

  it("uses a returning-user welcome without asking for the user's name again", () => {
    const instruction = buildReturningWelcomeInstruction(zhProfile);

    expect(instruction).toContain("verified name");
    expect(instruction).toContain("greet the user by their verified name");
    expect(instruction).toContain("topic recap from the last conversation");
    expect(instruction).toContain("Ask only what language");
    expect(instruction).toContain("Do not ask what to call the user again");
    expect(instruction).not.toContain("ask only what you should call them");
    expect(instruction).not.toContain("first-time voice welcome");
  });

  it("does not ask target language again when it is known", () => {
    const instruction = buildReturningWelcomeInstruction(zhProfile, {
      targetLanguageName: "English",
    });

    expect(instruction).toContain("current target language is English");
    expect(instruction).toContain("Do not ask the target language again");
    expect(instruction).toContain("real life or work situation");
    expect(instruction).not.toContain("Ask only what language they want");
  });

  it("asks continue or switch when recent scenario is known", () => {
    const instruction = buildReturningWelcomeInstruction(zhProfile, {
      recentScenarioLabel: "旅行沟通",
      recentScenarioPromptLabel: "travel service conversation",
      recentScenarioRoleLabel: "a helpful hotel staff member",
      recentScenarioUserGoal: "ask for help and confirm the next step",
      targetLanguageName: "Spanish",
    });

    expect(instruction).toContain("current target language is Spanish");
    expect(instruction).toContain("recent practice scenario is 旅行沟通");
    expect(instruction).toContain("Ask only whether to continue");
    expect(instruction).toContain("start that scenario in Spanish");
    expect(instruction).toContain("travel service conversation");
    expect(instruction).toContain("hotel staff");
    expect(instruction).toContain("Do not ask what real life situation");
  });

  it("keeps topic recap out of ordinary opening turns by default", () => {
    const instruction = buildTopicRecapInstruction(
      "The user practiced ordering food in Spanish and sounded more comfortable with simple restaurant questions.",
    );

    expect(instruction).toContain("after the user speaks");
    expect(instruction).not.toContain("in the opener");
  });

  it("allows returning welcome to use one light topic recap detail in the opener", () => {
    const instruction = buildTopicRecapInstruction(
      "The user practiced ordering food in Spanish and sounded more comfortable with simple restaurant questions.",
      { allowOpeningContinuity: true },
    );

    expect(instruction).toContain("returning-user welcome");
    expect(instruction).toContain("in the opener");
    expect(instruction).toContain("before the next one-question opener");
    expect(instruction).not.toContain("after the user speaks");
  });
});
