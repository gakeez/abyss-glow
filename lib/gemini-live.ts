import { LIVE_TURN_COVERAGE_ONLY_ACTIVITY } from "@/lib/live-usage";

type LiveHandlers = {
  onAudio: (pcmData: ArrayBuffer) => void;
  onUserTranscript: (text: string) => void;
  onAgentTranscript: (text: string) => void;
  onUsageMetadata: (usageMetadata: unknown) => void;
  onTurnComplete: () => void;
  onInterrupted: () => void;
  onSetupComplete: () => void | Promise<void>;
  onError: (error: LiveError) => void;
};

type ConnectOptions = {
  apiKey: string;
  initialClientText?: string;
  systemPrompt: string;
  voiceName: string;
  model?: string;
};

type GeminiLiveSetupMessage = {
  setup: {
    model: string;
    generationConfig: {
      responseModalities: string[];
      thinkingConfig: {
        thinkingBudget: number;
      };
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: string;
          };
        };
      };
    };
    systemInstruction: {
      parts: Array<{
        text: string;
      }>;
    };
    inputAudioTranscription: Record<string, never>;
    outputAudioTranscription: Record<string, never>;
    realtimeInputConfig: {
      turnCoverage: typeof LIVE_TURN_COVERAGE_ONLY_ACTIVITY;
      automaticActivityDetection: {
        disabled: boolean;
        startOfSpeechSensitivity: string;
        endOfSpeechSensitivity: string;
        prefixPaddingMs: number;
        silenceDurationMs: number;
      };
    };
  };
};

type GeminiLiveClientContentMessage = {
  clientContent: {
    turns: Array<{
      role: "user";
      parts: Array<{
        text: string;
      }>;
    }>;
    turnComplete: true;
  };
};

export type LiveError = {
  detail: string;
  title?: string;
};

function normalizeModelName(model: string) {
  return model.startsWith("models/") ? model : `models/${model}`;
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (let index = 0; index < bytes.byteLength; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }

  return btoa(binary);
}

function base64ToArrayBuffer(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes.buffer;
}

async function readWebSocketMessage(
  data: string | Blob | ArrayBuffer | ArrayBufferView,
) {
  if (typeof data === "string") {
    return data;
  }

  if (data instanceof Blob) {
    return data.text();
  }

  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }

  return new TextDecoder().decode(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  );
}

export function getDefaultLiveModel() {
  return (
    process.env.NEXT_PUBLIC_GEMINI_LIVE_MODEL ??
    "gemini-2.5-flash-native-audio-preview-12-2025"
  );
}

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private readonly handlers: LiveHandlers;
  private didDisconnectManually = false;

  constructor(handlers: LiveHandlers) {
    this.handlers = handlers;
  }

  async connect(options: ConnectOptions) {
    const {
      apiKey,
      initialClientText,
      systemPrompt,
      voiceName,
      model = getDefaultLiveModel(),
    } = options;

    if (this.ws && this.ws.readyState !== WebSocket.CLOSED) {
      this.disconnect();
    }

    this.didDisconnectManually = false;

    const isEphemeralToken = apiKey.startsWith("auth_tokens/");
    const apiVersion = isEphemeralToken ? "v1alpha" : "v1beta";
    const method = isEphemeralToken
      ? "BidiGenerateContentConstrained"
      : "BidiGenerateContent";
    const keyName = isEphemeralToken ? "access_token" : "key";
    const endpoint = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${apiVersion}.GenerativeService.${method}`;

    this.ws = new WebSocket(`${endpoint}?${keyName}=${encodeURIComponent(apiKey)}`);

    this.ws.onopen = () => {
      const setupMessage: GeminiLiveSetupMessage = {
        setup: {
          model: normalizeModelName(model),
          generationConfig: {
            responseModalities: ["AUDIO"],
            thinkingConfig: {
              thinkingBudget: 0,
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          realtimeInputConfig: {
            turnCoverage: LIVE_TURN_COVERAGE_ONLY_ACTIVITY,
            automaticActivityDetection: {
              disabled: false,
              startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
              endOfSpeechSensitivity: "END_SENSITIVITY_LOW",
              prefixPaddingMs: 20,
              silenceDurationMs: 1200,
            },
          },
        },
      };

      this.ws?.send(JSON.stringify(setupMessage));
    };

    this.ws.onmessage = async (
      event: MessageEvent<string | Blob | ArrayBuffer | ArrayBufferView>,
    ) => {
      try {
        const rawPayload = await readWebSocketMessage(event.data);
        const payload = JSON.parse(rawPayload) as {
          setupComplete?: Record<string, never>;
          serverContent?: {
            interrupted?: boolean;
            turnComplete?: boolean;
            inputTranscription?: { text?: string };
            outputTranscription?: { text?: string };
            modelTurn?: {
              parts?: Array<{
                text?: string;
                thought?: boolean;
                inlineData?: {
                  data?: string;
                  mimeType?: string;
                };
              }>;
            };
          };
          goAway?: {
            timeLeft?: string;
          };
          usageMetadata?: unknown;
          usage_metadata?: unknown;
        };

        const usageMetadata = payload.usageMetadata ?? payload.usage_metadata;
        if (usageMetadata) {
          this.handlers.onUsageMetadata(usageMetadata);
        }

        if (payload.setupComplete) {
          Promise.resolve(this.handlers.onSetupComplete())
            .then(() => {
              if (initialClientText) {
                this.sendClientTextTurn(initialClientText);
              }
            })
            .catch((error: unknown) => {
              const detail =
                error instanceof Error
                  ? error.message
                  : "Failed after Gemini setup completed.";
              this.handlers.onError({ detail });
            });
          return;
        }

        if (payload.goAway?.timeLeft) {
          this.handlers.onError({
            title: "the glow slipped away",
            detail: "The connection ended. Tap to begin again.",
          });
          return;
        }

        const serverContent = payload.serverContent;
        if (!serverContent) {
          return;
        }

        if (serverContent.interrupted) {
          this.handlers.onInterrupted();
        }

        const inputTranscript = serverContent.inputTranscription?.text?.trim();
        if (inputTranscript) {
          this.handlers.onUserTranscript(inputTranscript);
        }

        const outputTranscript = serverContent.outputTranscription?.text?.trim();
        if (outputTranscript) {
          this.handlers.onAgentTranscript(outputTranscript);
        }

        if (serverContent.modelTurn?.parts?.length) {
          for (const part of serverContent.modelTurn.parts) {
            // In Live audio mode, part.text may contain non-spoken thought summaries.
            if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/pcm")) {
              this.handlers.onAudio(base64ToArrayBuffer(part.inlineData.data));
            }
          }
        }

        if (serverContent.turnComplete) {
          this.handlers.onTurnComplete();
        }
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : "Failed to parse Gemini Live message.";
        this.handlers.onError({ detail });
      }
    };

    this.ws.onerror = () => {
      this.handlers.onError({ detail: "Gemini Live WebSocket error." });
    };

    this.ws.onclose = (event) => {
      if (!this.didDisconnectManually && event.code !== 1000) {
        const detail = event.reason
          ? `Gemini Live socket closed (${event.code}): ${event.reason}`
          : `Gemini Live socket closed unexpectedly (${event.code}).`;
        this.handlers.onError({ detail });
      }
    };
  }

  sendAudio(pcm16Buffer: ArrayBuffer) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: arrayBufferToBase64(pcm16Buffer),
            mimeType: "audio/pcm;rate=16000",
          },
        },
      }),
    );
    return true;
  }

  sendClientText(text: string) {
    return this.sendClientTextTurn(text);
  }

  private sendClientTextTurn(text: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    const message: GeminiLiveClientContentMessage = {
      clientContent: {
        turns: [
          {
            role: "user",
            parts: [{ text }],
          },
        ],
        turnComplete: true,
      },
    };

    this.ws.send(JSON.stringify(message));
    return true;
  }

  disconnect() {
    this.didDisconnectManually = true;

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close(1000, "Client disconnected.");
      }

      this.ws = null;
    }
  }
}
