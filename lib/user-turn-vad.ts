export const USER_TURN_VAD_SCHEMA_VERSION = "user_turn_vad_v1";

export const USER_TURN_VAD_QUALITY_FLAGS = [
  "short_speech",
  "long_turn",
  "boundary_uncertain",
  "high_noise_floor",
  "low_speech_energy",
  "forced_end",
] as const;

export type UserTurnVadQualityFlag =
  (typeof USER_TURN_VAD_QUALITY_FLAGS)[number];

export type UserTurnVadMetadata = {
  schemaVersion: typeof USER_TURN_VAD_SCHEMA_VERSION;
  speechDurationMs: number;
  leadingPrerollMs: number;
  trailingPostrollMs: number;
  noiseFloorRms: number;
  averageSpeechRms: number;
  peak: number;
  qualityFlags: UserTurnVadQualityFlag[];
};

export type UserTurnVadFrame = {
  durationMs: number;
  rms: number;
  peak: number;
  noiseFloorRms: number;
  isSpeech: boolean;
  isStrongSpeech: boolean;
};

export type UserTurnVadProcessResult = {
  action: "none" | "start" | "continue" | "end" | "force_end";
  frame: UserTurnVadFrame;
  metadata?: UserTurnVadMetadata;
  trimTrailingAudioMs?: number;
};

export type UserTurnVadFinishReason =
  | "silence"
  | "external_boundary"
  | "interrupted"
  | "manual_end"
  | "max_duration";

type UserTurnVadOptions = {
  sampleRate: number;
  initialNoiseFloorRms: number;
  minNoiseFloorRms: number;
  maxNoiseFloorRms: number;
  baseSpeechRmsThreshold: number;
  peakSpeechThreshold: number;
  strongSpeechRmsThreshold: number;
  strongPeakThreshold: number;
  speechNoiseFloorMultiplier: number;
  strongNoiseFloorMultiplier: number;
  speechStartWindowFrames: number;
  speechStartRequiredFrames: number;
  endSilenceMs: number;
  postrollMs: number;
  maxTurnMs: number;
  shortSpeechMs: number;
  highNoiseFloorRms: number;
  lowSpeechEnergyRms: number;
};

export type UserTurnVadConfig = Partial<UserTurnVadOptions>;

const DEFAULT_USER_TURN_VAD_OPTIONS: UserTurnVadOptions = {
  sampleRate: 16000,
  initialNoiseFloorRms: 0.004,
  minNoiseFloorRms: 0.002,
  maxNoiseFloorRms: 0.05,
  baseSpeechRmsThreshold: 0.012,
  peakSpeechThreshold: 0.1,
  strongSpeechRmsThreshold: 0.026,
  strongPeakThreshold: 0.18,
  speechNoiseFloorMultiplier: 2.6,
  strongNoiseFloorMultiplier: 4.2,
  speechStartWindowFrames: 3,
  speechStartRequiredFrames: 2,
  endSilenceMs: 1200,
  postrollMs: 600,
  maxTurnMs: 54_500,
  shortSpeechMs: 500,
  highNoiseFloorRms: 0.025,
  lowSpeechEnergyRms: 0.014,
};

const QUALITY_FLAG_SET = new Set<string>(USER_TURN_VAD_QUALITY_FLAGS);

export function createUserTurnVad(config: UserTurnVadConfig = {}) {
  const options = { ...DEFAULT_USER_TURN_VAD_OPTIONS, ...config };
  let noiseFloorRms = options.initialNoiseFloorRms;
  let state: "idle" | "speaking" = "idle";
  let recentSpeechFrames: boolean[] = [];
  let turnDurationMs = 0;
  let speechDurationMs = 0;
  let trailingSilenceMs = 0;
  let averageSpeechRmsWeighted = 0;
  let averageSpeechRmsDurationMs = 0;
  let peak = 0;
  let maxObservedNoiseFloorRms = noiseFloorRms;

  const updateNoiseFloor = (rms: number) => {
    noiseFloorRms = clamp(
      noiseFloorRms * 0.92 + rms * 0.08,
      options.minNoiseFloorRms,
      options.maxNoiseFloorRms,
    );
    maxObservedNoiseFloorRms = Math.max(maxObservedNoiseFloorRms, noiseFloorRms);
  };

  const resetTurn = () => {
    state = "idle";
    recentSpeechFrames = [];
    turnDurationMs = 0;
    speechDurationMs = 0;
    trailingSilenceMs = 0;
    averageSpeechRmsWeighted = 0;
    averageSpeechRmsDurationMs = 0;
    peak = 0;
    maxObservedNoiseFloorRms = noiseFloorRms;
  };

  const recordFrame = (frame: UserTurnVadFrame) => {
    turnDurationMs += frame.durationMs;
    peak = Math.max(peak, frame.peak);
    maxObservedNoiseFloorRms = Math.max(
      maxObservedNoiseFloorRms,
      frame.noiseFloorRms,
    );

    if (frame.isSpeech) {
      speechDurationMs += frame.durationMs;
      averageSpeechRmsWeighted += frame.rms * frame.durationMs;
      averageSpeechRmsDurationMs += frame.durationMs;
      trailingSilenceMs = 0;
      return;
    }

    trailingSilenceMs += frame.durationMs;
    updateNoiseFloor(frame.rms);
  };

  const buildMetadata = (
    reason: UserTurnVadFinishReason,
  ): UserTurnVadMetadata => {
    const averageSpeechRms =
      averageSpeechRmsDurationMs > 0
        ? averageSpeechRmsWeighted / averageSpeechRmsDurationMs
        : 0;
    const qualityFlags: UserTurnVadQualityFlag[] = [];

    if (speechDurationMs > 0 && speechDurationMs < options.shortSpeechMs) {
      qualityFlags.push("short_speech");
    }

    if (reason === "max_duration" || turnDurationMs >= options.maxTurnMs) {
      qualityFlags.push("long_turn", "forced_end", "boundary_uncertain");
    }

    if (reason === "interrupted" || reason === "manual_end") {
      qualityFlags.push("forced_end", "boundary_uncertain");
    }

    if (maxObservedNoiseFloorRms >= options.highNoiseFloorRms) {
      qualityFlags.push("high_noise_floor");
    }

    if (
      speechDurationMs === 0 ||
      (averageSpeechRms > 0 && averageSpeechRms < options.lowSpeechEnergyRms)
    ) {
      qualityFlags.push("low_speech_energy");
    }

    if (speechDurationMs === 0) {
      qualityFlags.push("boundary_uncertain");
    }

    return {
      schemaVersion: USER_TURN_VAD_SCHEMA_VERSION,
      speechDurationMs: Math.round(speechDurationMs),
      leadingPrerollMs: 0,
      trailingPostrollMs: Math.round(
        Math.min(options.postrollMs, trailingSilenceMs),
      ),
      noiseFloorRms: roundMetric(maxObservedNoiseFloorRms),
      averageSpeechRms: roundMetric(averageSpeechRms),
      peak: roundMetric(peak),
      qualityFlags: uniqueQualityFlags(qualityFlags),
    };
  };

  const finish = (reason: UserTurnVadFinishReason) => {
    if (state === "idle" && turnDurationMs <= 0) {
      return null;
    }

    const metadata = buildMetadata(reason);
    resetTurn();
    return metadata;
  };

  const beginTurn = (frame?: UserTurnVadFrame) => {
    state = "speaking";
    recentSpeechFrames = [];
    turnDurationMs = 0;
    speechDurationMs = 0;
    trailingSilenceMs = 0;
    averageSpeechRmsWeighted = 0;
    averageSpeechRmsDurationMs = 0;
    peak = 0;
    maxObservedNoiseFloorRms = noiseFloorRms;

    if (frame) {
      recordFrame(frame);
    }
  };

  return {
    processFrame(buffer: ArrayBuffer): UserTurnVadProcessResult {
      const frame = analyzeUserTurnVadFrame(buffer, options, noiseFloorRms);

      if (state === "idle") {
        if (!frame.isSpeech) {
          updateNoiseFloor(frame.rms);
        }

        recentSpeechFrames.push(frame.isSpeech);
        recentSpeechFrames = recentSpeechFrames.slice(
          -options.speechStartWindowFrames,
        );

        const speechFrameCount = recentSpeechFrames.filter(Boolean).length;
        if (
          frame.isStrongSpeech ||
          speechFrameCount >= options.speechStartRequiredFrames
        ) {
          beginTurn(frame);
          return { action: "start", frame };
        }

        return { action: "none", frame };
      }

      recordFrame(frame);

      if (turnDurationMs >= options.maxTurnMs) {
        const metadata = buildMetadata("max_duration");
        resetTurn();
        return {
          action: "force_end",
          frame,
          metadata,
          trimTrailingAudioMs: 0,
        };
      }

      if (!frame.isSpeech && trailingSilenceMs >= options.endSilenceMs) {
        const metadata = buildMetadata("silence");
        const trimTrailingAudioMs = Math.max(
          0,
          trailingSilenceMs - options.postrollMs,
        );
        resetTurn();
        return {
          action: "end",
          frame,
          metadata,
          trimTrailingAudioMs,
        };
      }

      return { action: "continue", frame };
    },
    forceStart() {
      if (state === "idle") {
        beginTurn();
      }
    },
    finish,
    reset: resetTurn,
    isSpeaking() {
      return state === "speaking";
    },
  };
}

export type UserTurnVadController = ReturnType<typeof createUserTurnVad>;

export function analyzeUserTurnVadFrame(
  buffer: ArrayBuffer,
  options: UserTurnVadOptions = DEFAULT_USER_TURN_VAD_OPTIONS,
  noiseFloorRms = options.initialNoiseFloorRms,
): UserTurnVadFrame {
  const samples = new Int16Array(buffer);

  if (!samples.length) {
    return {
      durationMs: 0,
      rms: 0,
      peak: 0,
      noiseFloorRms,
      isSpeech: false,
      isStrongSpeech: false,
    };
  }

  let sumSquares = 0;
  let peak = 0;

  for (let index = 0; index < samples.length; index += 1) {
    const normalized = samples[index] / 32768;
    const abs = Math.abs(normalized);
    sumSquares += normalized * normalized;
    peak = Math.max(peak, abs);
  }

  const rms = Math.sqrt(sumSquares / samples.length);
  const durationMs = Math.round((samples.length / options.sampleRate) * 1000);
  const speechRmsThreshold = Math.max(
    options.baseSpeechRmsThreshold,
    noiseFloorRms * options.speechNoiseFloorMultiplier,
  );
  const strongSpeechRmsThreshold = Math.max(
    options.strongSpeechRmsThreshold,
    noiseFloorRms * options.strongNoiseFloorMultiplier,
  );
  const isPeakSpeech =
    peak >= options.peakSpeechThreshold &&
    rms >= Math.max(options.baseSpeechRmsThreshold * 0.65, noiseFloorRms * 1.6);
  const isStrongPeakSpeech =
    peak >= options.strongPeakThreshold && rms >= strongSpeechRmsThreshold;
  const isSpeech = rms >= speechRmsThreshold || isPeakSpeech;
  const isStrongSpeech = rms >= strongSpeechRmsThreshold || isStrongPeakSpeech;

  return {
    durationMs,
    rms: roundMetric(rms),
    peak: roundMetric(peak),
    noiseFloorRms: roundMetric(noiseFloorRms),
    isSpeech,
    isStrongSpeech,
  };
}

export function normalizeUserTurnVadMetadata(
  value: unknown,
): UserTurnVadMetadata | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== USER_TURN_VAD_SCHEMA_VERSION) {
    return null;
  }

  const speechDurationMs = parseBoundedNumber(record.speechDurationMs, 0, 600000);
  const leadingPrerollMs = parseBoundedNumber(record.leadingPrerollMs, 0, 10000);
  const trailingPostrollMs = parseBoundedNumber(
    record.trailingPostrollMs,
    0,
    10000,
  );
  const noiseFloorRms = parseBoundedNumber(record.noiseFloorRms, 0, 1);
  const averageSpeechRms = parseBoundedNumber(record.averageSpeechRms, 0, 1);
  const peak = parseBoundedNumber(record.peak, 0, 1);

  if (
    speechDurationMs == null ||
    leadingPrerollMs == null ||
    trailingPostrollMs == null ||
    noiseFloorRms == null ||
    averageSpeechRms == null ||
    peak == null
  ) {
    return null;
  }

  const qualityFlags = Array.isArray(record.qualityFlags)
    ? uniqueQualityFlags(
        record.qualityFlags.filter(
          (flag): flag is UserTurnVadQualityFlag =>
            typeof flag === "string" && QUALITY_FLAG_SET.has(flag),
        ),
      )
    : [];

  return {
    schemaVersion: USER_TURN_VAD_SCHEMA_VERSION,
    speechDurationMs: Math.round(speechDurationMs),
    leadingPrerollMs: Math.round(leadingPrerollMs),
    trailingPostrollMs: Math.round(trailingPostrollMs),
    noiseFloorRms: roundMetric(noiseFloorRms),
    averageSpeechRms: roundMetric(averageSpeechRms),
    peak: roundMetric(peak),
    qualityFlags,
  };
}

function uniqueQualityFlags(flags: UserTurnVadQualityFlag[]) {
  return Array.from(new Set(flags));
}

function parseBoundedNumber(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  if (value < min || value > max) {
    return null;
  }

  return value;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundMetric(value: number) {
  return Math.round(value * 100000) / 100000;
}
