export class CriticalFactWriteError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "CriticalFactWriteError";
  }
}

export type CriticalFactWriteFlushResult = {
  rejectedCount: number;
  settledCount: number;
  timedOut: boolean;
};

export function isRetryableCriticalFactWriteError(error: unknown) {
  if (!(error instanceof CriticalFactWriteError)) {
    return true;
  }

  if (error.status === undefined) {
    return true;
  }

  return (
    error.status === 408 ||
    error.status === 409 ||
    error.status === 423 ||
    error.status === 429 ||
    error.status >= 500
  );
}

export async function retryCriticalFactWrite<T>(
  operation: () => Promise<T>,
  {
    retryDelaysMs,
  }: {
    retryDelaysMs: number[];
  },
  sleep: (delayMs: number) => Promise<void> = defaultSleep,
) {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retryDelaysMs.length) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (
        attempt >= retryDelaysMs.length ||
        !isRetryableCriticalFactWriteError(error)
      ) {
        throw error;
      }

      await sleep(retryDelaysMs[attempt]);
    }

    attempt += 1;
  }

  throw lastError;
}

export async function waitForCriticalFactWrites(
  writes: Promise<unknown>[],
  timeoutMs: number,
  setTimer: typeof setTimeout = setTimeout,
  clearTimer: typeof clearTimeout = clearTimeout,
): Promise<CriticalFactWriteFlushResult> {
  if (!writes.length) {
    return { rejectedCount: 0, settledCount: 0, timedOut: false };
  }

  let timeout: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<"timeout">((resolve) => {
    timeout = setTimer(() => resolve("timeout"), timeoutMs);
  });
  const settledPromise = Promise.allSettled(writes);
  const result = await Promise.race([settledPromise, timeoutPromise]);

  if (timeout) {
    clearTimer(timeout);
  }

  if (result === "timeout") {
    return { rejectedCount: 0, settledCount: 0, timedOut: true };
  }

  return {
    rejectedCount: result.filter((item) => item.status === "rejected").length,
    settledCount: result.length,
    timedOut: false,
  };
}

function defaultSleep(delayMs: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs);
  });
}
