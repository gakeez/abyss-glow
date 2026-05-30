import { describe, expect, it } from "vitest";
import {
  buildReturningWelcomeStartSignal,
  buildTemporaryNicknameAcceptedSignal,
  buildWelcomeStartSignal,
  getDefaultWelcomeStyle,
  getStyleForVoicePreference,
  getVoiceNameForPreference,
  inferStyleFromVoicePreference,
  inferVoicePreference,
  isReturningScenarioContinuation,
  resolveOnboardingLanguageProfile,
} from "./onboarding-flow";

describe("onboarding flow helpers", () => {
  it("uses Chinese welcome copy for zh browser languages", () => {
    const profile = resolveOnboardingLanguageProfile({
      languages: ["zh-CN", "en-US"],
    });

    expect(profile.locale).toBe("zh");
    expect(profile.buttonLabel).toBe("点击说话");
    expect(profile.nativeLanguageName).toBe("Chinese (Mandarin)");
    expect(profile.welcomeText).toContain("可以先告诉我怎么称呼你吗");
  });

  it("falls back to English welcome copy for non-Chinese browsers", () => {
    const profile = resolveOnboardingLanguageProfile({
      language: "es-ES",
    });

    expect(profile.locale).toBe("en");
    expect(profile.buttonLabel).toBe("tap to talk");
    expect(profile.welcomeText).toContain("what I should call you");
  });

  it("builds a welcome start signal that asks only for the user's name", () => {
    const signal = buildWelcomeStartSignal(
      resolveOnboardingLanguageProfile({ language: "zh-CN" }),
    );

    expect(signal).toContain("Ask only what to call the user");
    expect(signal).toContain("Do not ask their target language");
  });

  it("builds a returning welcome signal that skips the name question", () => {
    const signal = buildReturningWelcomeStartSignal(
      resolveOnboardingLanguageProfile({ language: "zh-CN" }),
      "Steven",
    );

    expect(signal).toContain("verified name is Steven");
    expect(signal).toContain("Ask only what language");
    expect(signal).toContain("Do not ask what to call");
  });

  it("builds returning welcome context for a known target language", () => {
    const signal = buildReturningWelcomeStartSignal(
      resolveOnboardingLanguageProfile({ language: "zh-CN" }),
      "George",
      { targetLanguageName: "English" },
    );

    expect(signal).toContain("current target language is English");
    expect(signal).toContain("Do not ask what language");
    expect(signal).toContain("real life or work situation");
  });

  it("builds returning welcome context for a recent scenario", () => {
    const signal = buildReturningWelcomeStartSignal(
      resolveOnboardingLanguageProfile({ language: "zh-CN" }),
      "Mia",
      {
        recentScenarioLabel: "旅行沟通",
        recentScenarioPromptLabel: "travel service conversation",
        recentScenarioRoleLabel: "a helpful hotel staff member",
        recentScenarioUserGoal: "ask for help and confirm the next step",
        targetLanguageName: "Spanish",
      },
    );

    expect(signal).toContain("current target language is Spanish");
    expect(signal).toContain("most recent practice scenario is 旅行沟通");
    expect(signal).toContain("Ask whether to continue it or switch");
    expect(signal).toContain("travel service conversation");
    expect(signal).toContain("hotel staff");
  });

  it("recognizes short returning scenario continuation replies", () => {
    expect(isReturningScenarioContinuation("继续")).toBe(true);
    expect(isReturningScenarioContinuation("same one please")).toBe(true);
    expect(isReturningScenarioContinuation("今天换西班牙语旅行")).toBe(false);
  });

  it("marks temporary nickname acceptance as session-only", () => {
    const signal = buildTemporaryNicknameAcceptedSignal(
      resolveOnboardingLanguageProfile({ language: "zh-CN" }),
    );

    expect(signal).toContain("temporary nickname");
    expect(signal).toContain("session only");
    expect(signal).toContain("user's verified real name");
  });

  it("keeps voice preference names behind natural labels", () => {
    expect(getDefaultWelcomeStyle()).toBe("warm");
    expect(getVoiceNameForPreference("gentle")).toBeTruthy();
    expect(getVoiceNameForPreference("clear")).toBe("Kore");
  });

  it("maps natural voice preference words to existing styles", () => {
    expect(inferStyleFromVoicePreference("声音温柔一点")).toBe("warm");
    expect(inferStyleFromVoicePreference("Can you sound more energetic?")).toBe(
      "witty",
    );
    expect(inferStyleFromVoicePreference("自然随和一点")).toBe("chill");
    expect(inferStyleFromVoicePreference("清晰一点")).toBe("warm");
  });

  it("keeps clear voice as a distinct Gemini voice preference", () => {
    const preference = inferVoicePreference("清晰一点");

    expect(preference).toBe("clear");
    expect(getVoiceNameForPreference("clear")).toBe("Kore");
    expect(getStyleForVoicePreference("clear")).toBe("warm");
  });
});
