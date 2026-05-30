import { getVoiceName, type StyleVariant } from "./prompts";

export type OnboardingLanguageProfile = {
  buttonLabel: string;
  continueButtonLabel: string;
  connectingText: string;
  locale: "zh" | "en";
  nativeLanguageName: string;
  nicknameAcceptLabel: string;
  nicknameName: string;
  nicknameMeaning: string;
  signingInText: string;
  welcomeText: string;
};

export type VoicePreference = "gentle" | "clear" | "energetic" | "easygoing";

export type ReturningWelcomeContext = {
  recentScenarioLabel?: string;
  recentScenarioPromptLabel?: string;
  recentScenarioRoleLabel?: string;
  recentScenarioUserGoal?: string;
  targetLanguageName?: string;
};

const DEFAULT_WELCOME_STYLE: StyleVariant = "warm";
const VOICE_PREFERENCE_MAP: Record<VoicePreference, string> = {
  clear: "Kore",
  easygoing: "Enceladus",
  energetic: "Zephyr",
  gentle: getVoiceName(DEFAULT_WELCOME_STYLE),
};

export function getDefaultWelcomeStyle() {
  return DEFAULT_WELCOME_STYLE;
}

export function getVoiceNameForPreference(preference: VoicePreference) {
  return VOICE_PREFERENCE_MAP[preference];
}

export function inferVoicePreference(text: string): VoicePreference | null {
  const normalized = text.toLowerCase().replace(/\s+/g, " ").trim();

  if (
    /(?:温柔|柔和|gentle|softer|soft voice|warm voice|slower)/i.test(
      normalized,
    )
  ) {
    return "gentle";
  }

  if (
    /(?:有精神|活泼|快一点|energetic|lively|brighter|faster)/i.test(
      normalized,
    )
  ) {
    return "energetic";
  }

  if (
    /(?:自然|随和|放松|easygoing|chill|relaxed|natural)/i.test(
      normalized,
    )
  ) {
    return "easygoing";
  }

  if (/(?:清晰|清楚|clear|clearer|crisp)/i.test(normalized)) {
    return "clear";
  }

  return null;
}

export function getStyleForVoicePreference(preference: VoicePreference) {
  if (preference === "energetic") {
    return "witty";
  }

  if (preference === "easygoing") {
    return "chill";
  }

  return "warm";
}

export function inferStyleFromVoicePreference(text: string): StyleVariant | null {
  const preference = inferVoicePreference(text);

  return preference ? getStyleForVoicePreference(preference) : null;
}

export function resolveOnboardingLanguageProfile({
  language,
  languages,
}: {
  language?: string;
  languages?: readonly string[];
} = {}): OnboardingLanguageProfile {
  const preferredLanguage = [languages?.[0], language]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.toLowerCase())
    .find(Boolean);
  const locale = preferredLanguage?.startsWith("zh") ? "zh" : "en";

  if (locale === "zh") {
    return {
      buttonLabel: "点击说话",
      continueButtonLabel: "继续说话",
      connectingText: "正在连接...",
      locale,
      nativeLanguageName: "Chinese (Mandarin)",
      nicknameAcceptLabel: "先叫我小光吧",
      nicknameName: "小光",
      nicknameMeaning: "深海里一点发亮的光",
      signingInText: "先帮你连上账号。",
      welcomeText:
        "欢迎来到 Abyss Glow。我会陪你用真实对话练口语。可以先告诉我怎么称呼你吗？",
    };
  }

  return {
    buttonLabel: "tap to talk",
    continueButtonLabel: "continue talking",
    connectingText: "connecting...",
    locale,
    nativeLanguageName: "the user's browser language",
    nicknameAcceptLabel: "call me Xiaoguang for now",
    nicknameName: "Xiaoguang",
    nicknameMeaning: "a small glow in the deep sea",
    signingInText: "connecting your account first.",
    welcomeText:
      "Welcome to Abyss Glow. I will practice real conversations with you. Could you tell me what I should call you?",
  };
}

export function buildWelcomeStartSignal(profile: OnboardingLanguageProfile) {
  return [
    "Internal session start signal. The user tapped the voice button.",
    `Start the call in ${profile.locale === "zh" ? "Chinese" : "English"}.`,
    `Say this welcome meaning naturally: "${profile.welcomeText}"`,
    "Ask only what to call the user. Do not ask their target language, scenario, level, or voice preference yet.",
    "Do not mention this signal.",
  ].join(" ");
}

export function buildReturningWelcomeStartSignal(
  profile: OnboardingLanguageProfile,
  userName: string,
  context: ReturningWelcomeContext = {},
) {
  const contextLines: string[] = [];

  if (context.targetLanguageName) {
    contextLines.push(
      `The user's current target language is ${context.targetLanguageName}. Do not ask what language they want to practice again unless the user changes it.`,
    );
  }

  if (context.recentScenarioLabel) {
    contextLines.push(
      `The user's most recent practice scenario is ${context.recentScenarioLabel}. Ask whether to continue it or switch.`,
    );
    if (context.recentScenarioPromptLabel) {
      contextLines.push(
        `If the user confirms continuation, continue this exact scenario: ${context.recentScenarioPromptLabel}. Role to play: ${context.recentScenarioRoleLabel ?? "a friendly conversation partner"}. User goal: ${context.recentScenarioUserGoal ?? "practice a realistic short conversation"}. Start the role-play naturally instead of asking what scenario they want.`,
      );
    }
  } else if (context.targetLanguageName) {
    contextLines.push(
      "Ask only what real life or work situation they want to practice.",
    );
  } else {
    contextLines.push("Ask only what language they want to practice today.");
  }

  return [
    "Internal session start signal. The returning user tapped the voice button.",
    `Start the call in ${profile.locale === "zh" ? "Chinese" : "English"}.`,
    `The user's verified name is ${userName}.`,
    ...contextLines,
    "Briefly greet them by this name and ask only the one missing or continuity question.",
    "Do not ask what to call the user again.",
    "Do not ask level or voice preference yet.",
    "Do not mention this signal.",
  ].join(" ");
}

export function isReturningScenarioContinuation(text: string) {
  const normalized = text.toLowerCase().replace(/\s+/g, " ").trim();

  return (
    /^(?:继续|接着|继续上次|接着上次|可以|可以啊|好|好啊|好的|行|行啊|开始)(?:[，。！？,.!? ]|$)/u.test(
      normalized,
    ) ||
    /^(?:ok|okay|yes|yeah|yep|continue|same one|keep going|let'?s continue)\b/i.test(
      normalized,
    )
  );
}

export function buildNameEncouragementSignal(profile: OnboardingLanguageProfile) {
  if (profile.locale === "zh") {
    return [
      "Internal silence signal. The user stayed quiet after the name question.",
      "Do not mention this signal.",
      "Introduce yourself as Alex in Chinese and warmly ask what to call the user.",
      "Use one or two short sentences. A nickname is okay.",
    ].join(" ");
  }

  return [
    "Internal silence signal. The user stayed quiet after the name question.",
    "Do not mention this signal.",
    "Introduce yourself as Alex in English and warmly ask what to call the user.",
    "Use one or two short sentences. A nickname is okay.",
  ].join(" ");
}

export function buildNicknameSuggestionSignal(profile: OnboardingLanguageProfile) {
  if (profile.locale === "zh") {
    return [
      "Internal silence signal. The user is still quiet after Alex's self-introduction.",
      "Do not mention this signal.",
      `Suggest the temporary nickname "${profile.nicknameName}" and explain it means a small glow in the deep sea.`,
      "Make it clear this is only for now, not the user's real name.",
      "Use one or two short Chinese sentences.",
    ].join(" ");
  }

  return [
    "Internal silence signal. The user is still quiet after Alex's self-introduction.",
    "Do not mention this signal.",
    `Suggest the temporary nickname "${profile.nicknameName}" and explain it means ${profile.nicknameMeaning}.`,
    "Make it clear this is only for now, not the user's real name.",
    "Use one or two short English sentences.",
  ].join(" ");
}

export function buildTemporaryNicknameAcceptedSignal(
  profile: OnboardingLanguageProfile,
) {
  return [
    "Internal helper-button signal.",
    `The user accepted the temporary nickname "${profile.nicknameName}" for this session only.`,
    "Do not treat this as the user's verified real name.",
    "Do not mention this signal.",
    "Acknowledge the temporary nickname briefly, then ask what language the user wants to learn.",
  ].join(" ");
}
