export const LIVE_TURN_COVERAGE_ONLY_ACTIVITY =
  "TURN_INCLUDES_ONLY_ACTIVITY" as const;

const AUDIO_SAMPLE_RATE = 16000;
const AUDIO_BYTES_PER_SAMPLE = 2;
const MAX_RAW_USAGE_JSON_LENGTH = 4000;
const MAX_TEXT_FIELD_LENGTH = 200;

export type LiveUsageSnapshot = {
  model: string;
  voiceName: string;
  turnCoverage: string;
  usageEventCount: number;
  firstUsageAt: number | null;
  lastUsageAt: number | null;
  promptTokenCount: number | null;
  responseTokenCount: number | null;
  totalTokenCount: number | null;
  thoughtsTokenCount: number | null;
  inputTextTokens: number;
  inputAudioTokens: number;
  outputTextTokens: number;
  outputAudioTokens: number;
  clientAudioChunkCount: number;
  clientAudioBytes: number;
  clientAudioDurationMs: number;
  rawLastUsageJson: string | null;
};

type UsageDetails = {
  promptTokenCount: number | null;
  responseTokenCount: number | null;
  totalTokenCount: number | null;
  thoughtsTokenCount: number | null;
  inputTextTokens: number;
  inputAudioTokens: number;
  outputTextTokens: number;
  outputAudioTokens: number;
  rawLastUsageJson: string;
};

export function createLiveUsageSnapshot({
  model,
  voiceName,
  turnCoverage = LIVE_TURN_COVERAGE_ONLY_ACTIVITY,
}: {
  model: string;
  voiceName: string;
  turnCoverage?: string;
}): LiveUsageSnapshot {
  return {
    model: normalizeTextField(model) ?? "unknown",
    voiceName: normalizeTextField(voiceName) ?? "unknown",
    turnCoverage:
      normalizeTextField(turnCoverage) ?? LIVE_TURN_COVERAGE_ONLY_ACTIVITY,
    usageEventCount: 0,
    firstUsageAt: null,
    lastUsageAt: null,
    promptTokenCount: null,
    responseTokenCount: null,
    totalTokenCount: null,
    thoughtsTokenCount: null,
    inputTextTokens: 0,
    inputAudioTokens: 0,
    outputTextTokens: 0,
    outputAudioTokens: 0,
    clientAudioChunkCount: 0,
    clientAudioBytes: 0,
    clientAudioDurationMs: 0,
    rawLastUsageJson: null,
  };
}

export function cloneLiveUsageSnapshot(
  snapshot: LiveUsageSnapshot,
): LiveUsageSnapshot {
  return { ...snapshot };
}

export function recordClientAudioChunk(
  snapshot: LiveUsageSnapshot,
  byteLength: number,
) {
  if (!Number.isFinite(byteLength) || byteLength <= 0) {
    return false;
  }

  const normalizedBytes = Math.floor(byteLength);
  snapshot.clientAudioChunkCount += 1;
  snapshot.clientAudioBytes += normalizedBytes;
  snapshot.clientAudioDurationMs = Math.round(
    (snapshot.clientAudioBytes / AUDIO_BYTES_PER_SAMPLE / AUDIO_SAMPLE_RATE) *
      1000,
  );
  return true;
}

export function recordLiveUsageMetadata(
  snapshot: LiveUsageSnapshot,
  usageMetadata: unknown,
  observedAt = Date.now(),
) {
  const usage = parseUsageMetadata(usageMetadata);

  if (!usage) {
    return false;
  }

  snapshot.usageEventCount += 1;
  snapshot.firstUsageAt ??= observedAt;
  snapshot.lastUsageAt = observedAt;
  snapshot.rawLastUsageJson = usage.rawLastUsageJson;

  snapshot.promptTokenCount =
    usage.promptTokenCount ?? snapshot.promptTokenCount;
  snapshot.responseTokenCount =
    usage.responseTokenCount ?? snapshot.responseTokenCount;
  snapshot.totalTokenCount = usage.totalTokenCount ?? snapshot.totalTokenCount;
  snapshot.thoughtsTokenCount =
    usage.thoughtsTokenCount ?? snapshot.thoughtsTokenCount;

  snapshot.inputTextTokens = usage.inputTextTokens;
  snapshot.inputAudioTokens = usage.inputAudioTokens;
  snapshot.outputTextTokens = usage.outputTextTokens;
  snapshot.outputAudioTokens = usage.outputAudioTokens;

  return true;
}

export function normalizeLiveUsageSnapshot(
  value: unknown,
): LiveUsageSnapshot | null {
  if (!isObject(value)) {
    return null;
  }

  const snapshot = createLiveUsageSnapshot({
    model: readString(value, "model") ?? "unknown",
    voiceName: readString(value, "voiceName", "voice_name") ?? "unknown",
    turnCoverage:
      readString(value, "turnCoverage", "turn_coverage") ??
      LIVE_TURN_COVERAGE_ONLY_ACTIVITY,
  });

  snapshot.usageEventCount =
    readInteger(value, "usageEventCount", "usage_event_count") ?? 0;
  snapshot.firstUsageAt = readInteger(value, "firstUsageAt", "first_usage_at");
  snapshot.lastUsageAt = readInteger(value, "lastUsageAt", "last_usage_at");
  snapshot.promptTokenCount = readInteger(
    value,
    "promptTokenCount",
    "prompt_token_count",
  );
  snapshot.responseTokenCount = readInteger(
    value,
    "responseTokenCount",
    "response_token_count",
  );
  snapshot.totalTokenCount = readInteger(
    value,
    "totalTokenCount",
    "total_token_count",
  );
  snapshot.thoughtsTokenCount = readInteger(
    value,
    "thoughtsTokenCount",
    "thoughts_token_count",
  );
  snapshot.inputTextTokens = readInteger(
    value,
    "inputTextTokens",
    "input_text_tokens",
  ) ?? 0;
  snapshot.inputAudioTokens = readInteger(
    value,
    "inputAudioTokens",
    "input_audio_tokens",
  ) ?? 0;
  snapshot.outputTextTokens = readInteger(
    value,
    "outputTextTokens",
    "output_text_tokens",
  ) ?? 0;
  snapshot.outputAudioTokens = readInteger(
    value,
    "outputAudioTokens",
    "output_audio_tokens",
  ) ?? 0;
  snapshot.clientAudioChunkCount = readInteger(
    value,
    "clientAudioChunkCount",
    "client_audio_chunk_count",
  ) ?? 0;
  snapshot.clientAudioBytes = readInteger(
    value,
    "clientAudioBytes",
    "client_audio_bytes",
  ) ?? 0;
  snapshot.clientAudioDurationMs = readInteger(
    value,
    "clientAudioDurationMs",
    "client_audio_duration_ms",
  ) ?? 0;
  snapshot.rawLastUsageJson =
    readLongString(value, "rawLastUsageJson", "raw_last_usage_json") ?? null;

  return snapshot;
}

function parseUsageMetadata(value: unknown): UsageDetails | null {
  if (!isObject(value)) {
    return null;
  }

  const rawLastUsageJson = stringifyJson(value);
  const promptDetails = aggregateModalityTokens(
    readArray(value, "promptTokensDetails", "prompt_tokens_details"),
  );
  const responseDetails = aggregateModalityTokens(
    readArray(
      value,
      "responseTokensDetails",
      "response_tokens_details",
      "candidatesTokensDetails",
      "candidates_tokens_details",
    ),
  );
  const details: UsageDetails = {
    promptTokenCount: readInteger(
      value,
      "promptTokenCount",
      "prompt_token_count",
    ),
    responseTokenCount: readInteger(
      value,
      "responseTokenCount",
      "response_token_count",
      "candidatesTokenCount",
      "candidates_token_count",
    ),
    totalTokenCount: readInteger(value, "totalTokenCount", "total_token_count"),
    thoughtsTokenCount: readInteger(
      value,
      "thoughtsTokenCount",
      "thoughts_token_count",
    ),
    inputTextTokens: promptDetails.TEXT,
    inputAudioTokens: promptDetails.AUDIO,
    outputTextTokens: responseDetails.TEXT,
    outputAudioTokens: responseDetails.AUDIO,
    rawLastUsageJson,
  };

  const hasKnownValue =
    details.promptTokenCount !== null ||
    details.responseTokenCount !== null ||
    details.totalTokenCount !== null ||
    details.thoughtsTokenCount !== null ||
    details.inputTextTokens > 0 ||
    details.inputAudioTokens > 0 ||
    details.outputTextTokens > 0 ||
    details.outputAudioTokens > 0;

  return hasKnownValue ? details : null;
}

function aggregateModalityTokens(values: unknown[]) {
  const totals = {
    TEXT: 0,
    AUDIO: 0,
  };

  for (const value of values) {
    if (!isObject(value)) {
      continue;
    }

    const modality = normalizeModality(readString(value, "modality"));
    const tokenCount = readInteger(value, "tokenCount", "token_count");

    if (!modality || tokenCount === null) {
      continue;
    }

    totals[modality] += tokenCount;
  }

  return totals;
}

function normalizeModality(value: string | null) {
  if (!value) {
    return null;
  }

  const normalized = value.toUpperCase();

  if (normalized === "TEXT" || normalized.endsWith("_TEXT")) {
    return "TEXT" as const;
  }

  if (normalized === "AUDIO" || normalized.endsWith("_AUDIO")) {
    return "AUDIO" as const;
  }

  return null;
}

function readArray(value: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const candidate = value[key];

    if (Array.isArray(candidate)) {
      return candidate;
    }
  }

  return [];
}

function readInteger(value: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const candidate = value[key];
    const numberValue =
      typeof candidate === "number"
        ? candidate
        : typeof candidate === "string"
          ? Number(candidate)
          : NaN;

    if (Number.isFinite(numberValue) && numberValue >= 0) {
      return Math.floor(numberValue);
    }
  }

  return null;
}

function readString(value: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const candidate = value[key];
    const normalized = normalizeTextField(candidate);

    if (normalized) {
      return normalized;
    }
  }

  return null;
}

function readLongString(value: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const candidate = value[key];

    if (typeof candidate !== "string") {
      continue;
    }

    const normalized = candidate.trim();

    if (normalized) {
      return normalized.slice(0, MAX_RAW_USAGE_JSON_LENGTH);
    }
  }

  return null;
}

function normalizeTextField(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  return normalized.slice(0, MAX_TEXT_FIELD_LENGTH);
}

function stringifyJson(value: unknown) {
  try {
    return JSON.stringify(value).slice(0, MAX_RAW_USAGE_JSON_LENGTH);
  } catch {
    return "{}";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
