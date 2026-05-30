import { describe, expect, it, vi } from "vitest";
import {
  CriticalFactWriteError,
  isRetryableCriticalFactWriteError,
  retryCriticalFactWrite,
  waitForCriticalFactWrites,
} from "./critical-hard-facts";

describe("critical hard fact writes", () => {
  it("retries transient write failures", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new CriticalFactWriteError("busy", 503))
      .mockResolvedValueOnce("stored");
    const sleep = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await expect(
      retryCriticalFactWrite(operation, { retryDelaysMs: [25] }, sleep),
    ).resolves.toBe("stored");

    expect(operation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(25);
  });

  it("does not retry non-retryable request failures", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new CriticalFactWriteError("bad request", 400));

    await expect(
      retryCriticalFactWrite(operation, { retryDelaysMs: [25] }, async () => {}),
    ).rejects.toMatchObject({ status: 400 });

    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("waits for pending writes without throwing their failures", async () => {
    const result = await waitForCriticalFactWrites(
      [Promise.resolve("ok"), Promise.reject(new Error("failed"))],
      100,
    );

    expect(result).toEqual({
      rejectedCount: 1,
      settledCount: 2,
      timedOut: false,
    });
  });

  it("marks slow writes as timed out", async () => {
    const resultPromise = waitForCriticalFactWrites(
      [new Promise(() => {})],
      10,
    );

    await expect(resultPromise).resolves.toEqual({
      rejectedCount: 0,
      settledCount: 0,
      timedOut: true,
    });
  });

  it("treats network-like failures and server statuses as retryable", () => {
    expect(isRetryableCriticalFactWriteError(new Error("network"))).toBe(true);
    expect(isRetryableCriticalFactWriteError(new CriticalFactWriteError("busy", 503))).toBe(
      true,
    );
    expect(isRetryableCriticalFactWriteError(new CriticalFactWriteError("bad", 400))).toBe(
      false,
    );
  });
});
