import type { UserTurnVadMetadata } from "@/lib/user-turn-vad";

export type PostSessionSttAudioTurnInput = {
  clientMessageId: string;
  sequence: number;
  liveText?: string;
  vadMetadata?: UserTurnVadMetadata;
  sampleRate: 16000;
  channelCount: 1;
  encoding: "LINEAR16";
  durationMs: number;
  pcm16Base64: string;
};

export type PostSessionSttTurnResult = {
  sourceClientMessageId: string;
  sequence: number;
  liveText?: string;
  vadMetadata?: UserTurnVadMetadata;
  provider: "google_chirp_3";
  model: "chirp_3";
  languageCode: "en-US";
  phraseSetVersion: string;
  audioDurationMs: number;
  sttText: string | null;
  normalizedSttText: string | null;
  status: "ready" | "failed" | "skipped";
  errorText: string | null;
};

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

type GoogleRecognizeResponse = {
  results?: Array<{
    alternatives?: Array<{
      transcript?: string;
    }>;
  }>;
  error?: {
    message?: string;
  };
};

type CachedAccessToken = {
  token: string;
  expiresAt: number;
};

export type PostSessionSttConfig = {
  enabled: boolean;
  provider: "google_chirp_3";
  projectId: string;
  region: string;
  maxTurnMs: number;
  maxTotalAudioMs: number;
};

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CLOUD_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const DEFAULT_REGION = "us";
const DEFAULT_MAX_TURN_MS = 55_000;
const DEFAULT_MAX_TOTAL_AUDIO_MS = 180_000;
const PHRASE_SET_VERSION = "none_v1";

let cachedToken: CachedAccessToken | null = null;

export function getPostSessionSttConfig(): PostSessionSttConfig {
  return {
    enabled: process.env.POST_SESSION_STT_ENABLED === "true",
    provider: "google_chirp_3",
    projectId: process.env.GOOGLE_CLOUD_PROJECT ?? "",
    region: process.env.GOOGLE_CLOUD_REGION ?? DEFAULT_REGION,
    maxTurnMs: parsePositiveInteger(
      process.env.POST_SESSION_STT_MAX_TURN_MS,
      DEFAULT_MAX_TURN_MS,
    ),
    maxTotalAudioMs: parsePositiveInteger(
      process.env.POST_SESSION_STT_MAX_TOTAL_AUDIO_MS,
      DEFAULT_MAX_TOTAL_AUDIO_MS,
    ),
  };
}

export async function transcribePostSessionAudioTurns(
  audioTurns: PostSessionSttAudioTurnInput[],
  config = getPostSessionSttConfig(),
): Promise<PostSessionSttTurnResult[]> {
  if (!config.enabled) {
    return [];
  }

  if (!config.projectId) {
    throw new Error("GOOGLE_CLOUD_PROJECT is not configured.");
  }

  const results: PostSessionSttTurnResult[] = [];
  let totalDurationMs = 0;

  for (const turn of audioTurns) {
    const baseResult = {
      sourceClientMessageId: turn.clientMessageId,
      sequence: turn.sequence,
      liveText: turn.liveText,
      vadMetadata: turn.vadMetadata,
      provider: config.provider,
      model: "chirp_3" as const,
      languageCode: "en-US" as const,
      phraseSetVersion: PHRASE_SET_VERSION,
      audioDurationMs: turn.durationMs,
    };

    if (turn.durationMs > config.maxTurnMs) {
      results.push({
        ...baseResult,
        sttText: null,
        normalizedSttText: null,
        status: "skipped",
        errorText: "skipped_long_turn",
      });
      continue;
    }

    if (totalDurationMs + turn.durationMs > config.maxTotalAudioMs) {
      results.push({
        ...baseResult,
        sttText: null,
        normalizedSttText: null,
        status: "skipped",
        errorText: "skipped_total_audio_limit",
      });
      continue;
    }

    totalDurationMs += turn.durationMs;

    try {
      const sttText = await recognizeTurn(turn, config);
      const normalizedSttText = normalizeSttText(sttText);

      results.push({
        ...baseResult,
        sttText,
        normalizedSttText,
        status: normalizedSttText ? "ready" : "failed",
        errorText: normalizedSttText ? null : "empty_transcript",
      });
    } catch (error) {
      results.push({
        ...baseResult,
        sttText: null,
        normalizedSttText: null,
        status: "failed",
        errorText: clipError(error),
      });
    }
  }

  return results;
}

export function normalizeSttText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

async function recognizeTurn(
  turn: PostSessionSttAudioTurnInput,
  config: PostSessionSttConfig,
) {
  const accessToken = await getGoogleAccessToken();
  const endpoint = getSpeechEndpoint(config.region);
  const response = await fetch(
    `https://${endpoint}/v2/projects/${encodeURIComponent(
      config.projectId,
    )}/locations/${encodeURIComponent(config.region)}/recognizers/_:recognize`,
    {
      body: JSON.stringify({
        config: {
          explicitDecodingConfig: {
            encoding: "LINEAR16",
            sampleRateHertz: turn.sampleRate,
            audioChannelCount: turn.channelCount,
          },
          languageCodes: ["en-US"],
          model: "chirp_3",
          features: {
            enableAutomaticPunctuation: true,
          },
        },
        content: turn.pcm16Base64,
      }),
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      method: "POST",
    },
  );
  const payload = (await response.json().catch(() => null)) as
    | GoogleRecognizeResponse
    | null;

  if (!response.ok) {
    throw new Error(
      payload?.error?.message ?? `Google STT failed with ${response.status}.`,
    );
  }

  return (
    payload?.results
      ?.map((result) => result.alternatives?.[0]?.transcript?.trim())
      .filter((text): text is string => Boolean(text))
      .join(" ")
      .trim() ?? ""
  );
}

function getSpeechEndpoint(region: string) {
  return region === "global"
    ? "speech.googleapis.com"
    : `${region}-speech.googleapis.com`;
}

async function getGoogleAccessToken() {
  const now = Math.floor(Date.now() / 1000);

  if (cachedToken && cachedToken.expiresAt - 60 > now) {
    return cachedToken.token;
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(
    /\\n/g,
    "\n",
  );

  if (!clientEmail || !privateKey) {
    throw new Error("Google service account credentials are not configured.");
  }

  const assertion = await createServiceAccountAssertion({
    clientEmail,
    privateKey,
    now,
  });
  const response = await fetch(GOOGLE_TOKEN_URL, {
    body: new URLSearchParams({
      assertion,
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    }),
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    method: "POST",
  });
  const payload = (await response.json().catch(() => null)) as
    | GoogleTokenResponse
    | null;

  if (!response.ok || !payload?.access_token) {
    throw new Error(
      payload?.error_description ??
        payload?.error ??
        `Google token request failed with ${response.status}.`,
    );
  }

  cachedToken = {
    token: payload.access_token,
    expiresAt: now + (payload.expires_in ?? 3600),
  };

  return payload.access_token;
}

async function createServiceAccountAssertion({
  clientEmail,
  privateKey,
  now,
}: {
  clientEmail: string;
  privateKey: string;
  now: number;
}) {
  const header = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
  const claim = base64UrlEncodeJson({
    aud: GOOGLE_TOKEN_URL,
    exp: now + 3600,
    iat: now,
    iss: clientEmail,
    scope: GOOGLE_CLOUD_SCOPE,
  });
  const unsignedJwt = `${header}.${claim}`;
  const key = await importPrivateKey(privateKey);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsignedJwt),
  );

  return `${unsignedJwt}.${base64UrlEncodeBytes(new Uint8Array(signature))}`;
}

async function importPrivateKey(privateKey: string) {
  const pemBody = privateKey
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  if (!pemBody) {
    throw new Error("Google service account private key is invalid.");
  }

  const binary = base64ToBytes(pemBody);

  return crypto.subtle.importKey(
    "pkcs8",
    binary,
    {
      hash: "SHA-256",
      name: "RSASSA-PKCS1-v1_5",
    },
    false,
    ["sign"],
  );
}

function base64UrlEncodeJson(value: unknown) {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(value)));
}

function base64UrlEncodeBytes(bytes: Uint8Array) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function parsePositiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function clipError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, 500);
}
