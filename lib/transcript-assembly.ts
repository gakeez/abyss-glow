export type TranscriptSpeaker = "user" | "agent";

export type TranscriptMessage = {
  id: string;
  text: string;
  isUser: boolean;
  isStreaming: boolean;
  isResumeContext?: boolean;
};

type CreateTranscriptMessage<T extends TranscriptMessage> = (
  text: string,
  isUser: boolean,
) => T;

const KNOWN_JOINED_FRAGMENTS = new Set([
  "bas ketball",
  "day s",
  "endi ng",
  "fa vorite",
  "la ter",
  "la tely",
  "rem ember",
  "se ver",
  "se veral",
  "sever al",
  "wat chi",
  "watchi ng",
  "wi ld",
]);

function compactWhitespace(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function getLastToken(text: string) {
  return text.match(/[A-Za-z']+$/)?.[0] ?? "";
}

function startsWithPunctuation(text: string) {
  return /^[,.;:!?]/.test(text);
}

function isContractionFragment(text: string) {
  return /^'(?:ve|re|m|ll|d|s|t)\b/i.test(text) || /^n't\b/i.test(text);
}

function shouldJoinWordFragment(existingText: string, incomingText: string) {
  if (!/^[A-Za-z]+$/.test(incomingText)) {
    return false;
  }

  const lastToken = getLastToken(existingText);

  if (!lastToken || !/^[A-Za-z]+$/.test(lastToken)) {
    return false;
  }

  return KNOWN_JOINED_FRAGMENTS.has(
    `${lastToken.toLowerCase()} ${incomingText.toLowerCase()}`,
  );
}

function replaceCaseInsensitive(
  text: string,
  pattern: RegExp,
  replacement: string,
) {
  return text.replace(pattern, replacement);
}

export function normalizeFinalTranscriptText(text: string) {
  let normalized = compactWhitespace(text);

  if (!normalized) {
    return "";
  }

  normalized = normalized
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\b([A-Za-z]+)\s+'(ve|re|m|ll|d|s|t)\b/gi, "$1'$2")
    .replace(/\bcan\s+n't\b/gi, "can't")
    .replace(/\b(do|does|did|is|are|was|were|has|have|had|would|should|could)\s+n't\b/gi, "$1n't");

  normalized = replaceCaseInsensitive(normalized, /\bfa\s+vorite\b/gi, "favorite");
  normalized = replaceCaseInsensitive(
    normalized,
    /\bwat\s+chi\s+ng\b/gi,
    "watching",
  );
  normalized = replaceCaseInsensitive(normalized, /\bendi\s+ng\b/gi, "ending");
  normalized = replaceCaseInsensitive(normalized, /\bwi\s+ld\b/gi, "wild");
  normalized = replaceCaseInsensitive(normalized, /\bla\s+tely\b/gi, "lately");
  normalized = replaceCaseInsensitive(normalized, /\bla\s+ter\b/gi, "later");
  normalized = replaceCaseInsensitive(normalized, /\bday\s+s\b/gi, "days");
  normalized = replaceCaseInsensitive(normalized, /\brem\s+ember\b/gi, "remember");
  normalized = replaceCaseInsensitive(
    normalized,
    /\bbas\s+ketball\b/gi,
    "basketball",
  );
  normalized = replaceCaseInsensitive(normalized, /\bse\s+veral\b/gi, "several");
  normalized = replaceCaseInsensitive(normalized, /\bse\s+ver\s+al\b/gi, "several");

  return normalized;
}

export function mergeLiveTranscriptText(existingText: string, incomingText: string) {
  const existing = compactWhitespace(existingText);
  const incoming = compactWhitespace(incomingText);

  if (!incoming) {
    return normalizeFinalTranscriptText(existing);
  }

  if (!existing) {
    return normalizeFinalTranscriptText(incoming);
  }

  if (existing === incoming || existing.endsWith(incoming)) {
    return normalizeFinalTranscriptText(existing);
  }

  if (incoming.startsWith(existing)) {
    return normalizeFinalTranscriptText(incoming);
  }

  const separator =
    startsWithPunctuation(incoming) ||
    isContractionFragment(incoming) ||
    shouldJoinWordFragment(existing, incoming)
      ? ""
      : " ";

  return normalizeFinalTranscriptText(`${existing}${separator}${incoming}`);
}

export function finalizeTranscriptMessages<T extends TranscriptMessage>(
  messages: T[],
  target?: TranscriptSpeaker,
) {
  const next = messages.map((message) => ({
    ...message,
    text: normalizeFinalTranscriptText(message.text),
  }));

  for (let index = next.length - 1; index >= 0; index -= 1) {
    const message = next[index];
    const speakerMatches =
      target === undefined ||
      (target === "user" && message.isUser) ||
      (target === "agent" && !message.isUser);

    if (message.isStreaming && speakerMatches) {
      next[index] = { ...message, isStreaming: false };
      break;
    }
  }

  return next;
}

export function normalizeTranscriptMessages<T extends TranscriptMessage>(
  messages: T[],
) {
  return messages.map((message) => ({
    ...message,
    text: normalizeFinalTranscriptText(message.text),
  }));
}

export function upsertTranscriptMessage<T extends TranscriptMessage>(
  messages: T[],
  text: string,
  isUser: boolean,
  options: {
    createMessage: CreateTranscriptMessage<T>;
    forceNewTurn?: boolean;
    mergeIntoPreviousUser?: boolean;
  },
) {
  const cleanText = normalizeFinalTranscriptText(text);

  if (!cleanText) {
    return messages;
  }

  const next = [...messages];

  if (isUser && options.mergeIntoPreviousUser) {
    for (let index = next.length - 1; index >= 0; index -= 1) {
      const message = next[index];

      if (message.isUser && !message.isResumeContext) {
        next[index] = {
          ...message,
          text: mergeLiveTranscriptText(message.text, cleanText),
        };
        return next;
      }
    }
  }

  const last = next.at(-1);

  if (
    last &&
    last.isStreaming &&
    last.isUser !== isUser &&
    !options.mergeIntoPreviousUser
  ) {
    next[next.length - 1] = {
      ...last,
      isStreaming: false,
      text: normalizeFinalTranscriptText(last.text),
    };
  }

  const updatedLast = next.at(-1);

  if (
    updatedLast &&
    updatedLast.isStreaming &&
    updatedLast.isUser === isUser &&
    !options.forceNewTurn
  ) {
    next[next.length - 1] = {
      ...updatedLast,
      text: mergeLiveTranscriptText(updatedLast.text, cleanText),
    };
    return next;
  }

  next.push(options.createMessage(cleanText, isUser));

  return next;
}
