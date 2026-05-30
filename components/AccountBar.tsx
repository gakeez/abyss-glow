"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type AuthStatus = "authenticated" | "loading" | "unauthenticated";

type MemorySettingsPayload = {
  memoryEnabled?: boolean;
  error?: string;
};

type SoftMemoryListItem = {
  id: string;
  memoryType: string;
  summary: string;
  valueText: string | null;
  sourceCount: number;
  lastSeenAt: number;
  expiresAt: number | null;
};

type SoftMemoriesPayload = {
  memories?: SoftMemoryListItem[];
  error?: string;
};

type DeleteSoftMemoryPayload = {
  deleted?: boolean;
  memoryId?: string;
  error?: string;
};

export function AccountBar({
  authStatus,
  isSignedIn,
  onSignIn,
  onSignOut,
  quotaLabel,
  trialConsumed,
  trialRemainingMs,
  userEmail,
  userImage,
  userName,
}: {
  authStatus: AuthStatus;
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  quotaLabel: string;
  trialConsumed: boolean;
  trialRemainingMs: number;
  userEmail?: string | null;
  userImage?: string | null;
  userName?: string | null;
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState<boolean | null>(null);
  const [isMemoryLoading, setIsMemoryLoading] = useState(false);
  const [isMemoryUpdating, setIsMemoryUpdating] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const [softMemories, setSoftMemories] = useState<SoftMemoryListItem[]>([]);
  const [isSoftMemoryLoading, setIsSoftMemoryLoading] = useState(false);
  const [softMemoryError, setSoftMemoryError] = useState("");
  const [deletingMemoryIds, setDeletingMemoryIds] = useState<string[]>([]);
  const displayName = userName ?? userEmail ?? "you";
  const initial = displayName.trim().charAt(0).toLowerCase() || "a";
  const statusLabel = getStatusLabel({
    authStatus,
    isSignedIn,
    memoryEnabled,
    trialConsumed,
    trialRemainingMs,
  });

  const loadMemorySettings = useCallback(async () => {
    if (!isSignedIn) {
      return;
    }

    setIsMemoryLoading(true);
    setMemoryError("");

    try {
      const response = await fetch("/api/memory/settings");
      const payload = (await response.json().catch(() => null)) as
        | MemorySettingsPayload
        | null;

      if (!response.ok || typeof payload?.memoryEnabled !== "boolean") {
        throw new Error(payload?.error ?? "暂时无法读取记忆设置");
      }

      setMemoryEnabled(payload.memoryEnabled);
    } catch (error) {
      setMemoryError(getErrorMessage(error, "暂时无法读取记忆设置"));
    } finally {
      setIsMemoryLoading(false);
    }
  }, [isSignedIn]);

  const loadSoftMemories = useCallback(async () => {
    if (!isSignedIn) {
      return;
    }

    setIsSoftMemoryLoading(true);
    setSoftMemoryError("");

    try {
      const response = await fetch("/api/memory/soft-memories");
      const payload = (await response.json().catch(() => null)) as
        | SoftMemoriesPayload
        | null;

      if (!response.ok || !Array.isArray(payload?.memories)) {
        throw new Error(payload?.error ?? "暂时无法读取记忆片段");
      }

      setSoftMemories(payload.memories);
    } catch (error) {
      setSoftMemoryError(getErrorMessage(error, "暂时无法读取记忆片段"));
    } finally {
      setIsSoftMemoryLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isSignedIn) {
      setIsMenuOpen(false);
      setMemoryEnabled(null);
      setIsMemoryLoading(false);
      setIsMemoryUpdating(false);
      setMemoryError("");
      setSoftMemories([]);
      setIsSoftMemoryLoading(false);
      setSoftMemoryError("");
      setDeletingMemoryIds([]);
      return;
    }

    void loadMemorySettings();
  }, [isSignedIn, loadMemorySettings]);

  useEffect(() => {
    if (!isSignedIn || !isMenuOpen) {
      return;
    }

    void loadMemorySettings();
    void loadSoftMemories();
  }, [isMenuOpen, isSignedIn, loadMemorySettings, loadSoftMemories]);

  const handleMemoryToggle = useCallback(async () => {
    if (memoryEnabled === null || isMemoryUpdating) {
      return;
    }

    const nextMemoryEnabled = !memoryEnabled;
    setMemoryEnabled(nextMemoryEnabled);
    setIsMemoryUpdating(true);
    setMemoryError("");

    try {
      const response = await fetch("/api/memory/settings", {
        body: JSON.stringify({ memoryEnabled: nextMemoryEnabled }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      const payload = (await response.json().catch(() => null)) as
        | MemorySettingsPayload
        | null;

      if (!response.ok || typeof payload?.memoryEnabled !== "boolean") {
        throw new Error(payload?.error ?? "记忆设置更新失败");
      }

      setMemoryEnabled(payload.memoryEnabled);
    } catch (error) {
      setMemoryEnabled(memoryEnabled);
      setMemoryError(getErrorMessage(error, "记忆设置更新失败"));
    } finally {
      setIsMemoryUpdating(false);
    }
  }, [isMemoryUpdating, memoryEnabled]);

  const handleDeleteMemory = useCallback(async (memoryId: string) => {
    setDeletingMemoryIds((current) =>
      current.includes(memoryId) ? current : [...current, memoryId],
    );
    setSoftMemoryError("");

    try {
      const response = await fetch(
        `/api/memory/soft-memories/${encodeURIComponent(memoryId)}`,
        {
          method: "DELETE",
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | DeleteSoftMemoryPayload
        | null;

      if (!response.ok || !payload?.deleted) {
        throw new Error(payload?.error ?? "删除失败");
      }

      setSoftMemories((current) =>
        current.filter((memory) => memory.id !== memoryId),
      );
    } catch (error) {
      setSoftMemoryError(getErrorMessage(error, "删除失败"));
    } finally {
      setDeletingMemoryIds((current) =>
        current.filter((id) => id !== memoryId),
      );
    }
  }, []);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-5 pt-5 sm:px-8 sm:pt-6">
      <div className="flex items-center justify-between gap-3">
        <div className="pointer-events-auto flex min-w-0 items-center gap-3">
          <p className="glow-agent hidden shrink-0 text-[1.05rem] font-medium tracking-normal sm:block">
            abyss glow
          </p>
          <div className="flex min-w-0 items-center gap-2 rounded-full border border-[rgba(192,240,236,0.13)] bg-[rgba(3,13,28,0.42)] px-3.5 py-2 text-sm text-[rgba(232,228,239,0.86)] shadow-[0_0_24px_rgba(77,255,237,0.08),inset_0_0_18px_rgba(77,255,237,0.03)] backdrop-blur-[14px]">
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full bg-jelly-cyan shadow-[0_0_10px_rgba(77,255,237,0.82)]"
            />
            <span className="truncate">{statusLabel}</span>
          </div>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-3">
          <div className="hidden rounded-full border border-[rgba(192,240,236,0.1)] bg-[rgba(255,255,255,0.025)] px-4 py-2 text-sm text-[rgba(232,228,239,0.52)] shadow-[inset_0_0_16px_rgba(177,156,217,0.03)] backdrop-blur-[14px] sm:block">
            {quotaLabel}
          </div>

          {isSignedIn ? (
            <div className="relative">
              <button
                aria-expanded={isMenuOpen}
                aria-label="打开账号菜单"
                className="flex h-11 items-center gap-2 rounded-full border border-[rgba(77,255,237,0.35)] bg-[rgba(77,255,237,0.04)] py-1.5 pl-1.5 pr-3 text-sm text-[rgba(192,240,236,0.9)] shadow-[0_0_20px_rgba(77,255,237,0.13),inset_0_0_16px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.55)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.78)]"
                onClick={() => setIsMenuOpen((current) => !current)}
                type="button"
              >
                <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[rgba(192,240,236,0.22)] bg-[rgba(192,240,236,0.06)] text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_14px_rgba(77,255,237,0.14)]">
                  {userImage ? (
                    <img
                      alt=""
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                      src={userImage}
                    />
                  ) : (
                    initial
                  )}
                </span>
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {displayName}
                </span>
              </button>

              {isMenuOpen ? (
                <div
                  aria-label="账号和记忆"
                  className="transcript-scroll absolute right-0 mt-3 max-h-[calc(100dvh-96px)] w-[320px] max-w-[calc(100vw-40px)] overflow-y-auto rounded-2xl border border-[rgba(192,240,236,0.14)] bg-[rgba(3,13,28,0.86)] p-4 text-left shadow-[0_0_32px_rgba(77,255,237,0.12),inset_0_0_24px_rgba(77,255,237,0.035)] backdrop-blur-[18px]"
                  role="dialog"
                >
                  <p className="glow-agent truncate text-sm">{displayName}</p>
                  {userEmail ? (
                    <p className="mt-1 truncate text-xs text-[rgba(232,228,239,0.42)]">
                      {userEmail}
                    </p>
                  ) : null}

                  <div className="mt-4 border-t border-[rgba(192,240,236,0.1)] pt-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm text-[rgba(232,228,239,0.72)]">
                          记忆
                        </p>
                        <p className="mt-0.5 text-xs text-[rgba(232,228,239,0.34)]">
                          {memoryEnabled === false ? "关闭" : "开启"}
                        </p>
                      </div>
                      <button
                        aria-checked={memoryEnabled !== false}
                        className="relative h-11 w-[74px] shrink-0 rounded-full border border-[rgba(77,255,237,0.34)] bg-[rgba(77,255,237,0.04)] p-1 shadow-[inset_0_0_16px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.54)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.72)] disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={
                          isMemoryLoading ||
                          isMemoryUpdating ||
                          memoryEnabled === null
                        }
                        onClick={handleMemoryToggle}
                        role="switch"
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute top-1/2 h-8 w-8 -translate-y-1/2 rounded-full border border-[rgba(192,240,236,0.22)] transition-all duration-300 ease-[ease] ${
                            memoryEnabled === false
                              ? "left-1 bg-[rgba(232,228,239,0.08)] shadow-[0_0_10px_rgba(232,228,239,0.08)]"
                              : "left-[38px] bg-[rgba(77,255,237,0.16)] shadow-[0_0_16px_rgba(77,255,237,0.24)]"
                          }`}
                        />
                        <span className="sr-only">
                          {memoryEnabled === false
                            ? "开启记忆"
                            : "关闭记忆"}
                        </span>
                      </button>
                    </div>

                    {memoryError ? (
                      <p className="mt-3 text-xs leading-5 text-[rgba(192,240,236,0.52)]">
                        {memoryError}
                      </p>
                    ) : null}

                    <Link
                      className="mt-4 flex min-h-11 items-center justify-center rounded-full border border-[rgba(77,255,237,0.26)] bg-[rgba(77,255,237,0.035)] px-4 text-sm text-[rgba(192,240,236,0.82)] shadow-[0_0_16px_rgba(77,255,237,0.08),inset_0_0_14px_rgba(77,255,237,0.025)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.48)] hover:text-[rgba(192,240,236,0.96)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.68)]"
                      href="/memory"
                      onClick={() => setIsMenuOpen(false)}
                    >
                      管理记忆
                    </Link>

                    <AccountMenuLearningReportLink
                      onClick={() => setIsMenuOpen(false)}
                    />

                    <AccountMenuSavedExpressionsLink
                      onClick={() => setIsMenuOpen(false)}
                    />

                    <div className="mt-4 space-y-3">
                      <p className="text-xs text-[rgba(232,228,239,0.34)]">
                        记忆片段
                      </p>

                      {isSoftMemoryLoading ? (
                        <p className="text-sm text-[rgba(232,228,239,0.52)]">
                          正在读取
                        </p>
                      ) : softMemories.length > 0 ? (
                        <div className="max-h-48 space-y-3 overflow-y-auto pr-1 transcript-scroll">
                          {softMemories.map((memory) => {
                            const isDeleting = deletingMemoryIds.includes(
                              memory.id,
                            );

                            return (
                              <div
                                className="rounded-xl border border-[rgba(192,240,236,0.1)] bg-[rgba(255,255,255,0.025)] p-3 shadow-[inset_0_0_16px_rgba(177,156,217,0.025)]"
                                key={memory.id}
                              >
                                <p className="text-sm leading-6 text-[rgba(232,228,239,0.72)]">
                                  {memory.summary}
                                </p>
                                <button
                                  className="mt-3 min-h-11 rounded-full border border-[rgba(192,240,236,0.14)] px-4 text-sm text-[rgba(232,228,239,0.54)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.36)] hover:text-[rgba(192,240,236,0.84)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.6)] disabled:cursor-not-allowed disabled:opacity-45"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteMemory(memory.id)}
                                  type="button"
                                >
                                  {isDeleting ? "正在删除" : "删除"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-sm text-[rgba(232,228,239,0.52)]">
                          暂时没有
                        </p>
                      )}

                      {softMemoryError ? (
                        <p className="text-xs leading-5 text-[rgba(192,240,236,0.52)]">
                          {softMemoryError}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <button
                    className="mt-4 w-full rounded-full border border-[rgba(192,240,236,0.16)] px-4 py-2 text-sm text-[rgba(232,228,239,0.62)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.38)] hover:text-[rgba(192,240,236,0.9)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onSignOut();
                    }}
                    type="button"
                  >
                    退出登录
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              className="h-11 rounded-full border border-[rgba(77,255,237,0.68)] bg-[rgba(77,255,237,0.04)] px-5 text-sm font-medium text-[rgba(192,240,236,0.96)] shadow-[0_0_22px_rgba(77,255,237,0.18),inset_0_0_14px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:bg-[rgba(77,255,237,0.08)] focus-visible:outline-none focus-visible:border-[rgba(192,240,236,0.96)] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={authStatus === "loading"}
              onClick={onSignIn}
              type="button"
            >
              {authStatus === "loading" ? "正在检查" : "登录"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export function AccountMenuLearningReportLink({
  onClick,
}: {
  onClick?: () => void;
}) {
  return (
    <Link
      className="mt-3 block rounded-2xl border border-[rgba(77,255,237,0.18)] bg-[rgba(77,255,237,0.025)] px-4 py-3 text-left shadow-[0_0_16px_rgba(77,255,237,0.07),inset_0_0_14px_rgba(77,255,237,0.02)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.38)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]"
      href="/reports"
      onClick={onClick}
    >
      <span className="block text-sm text-[rgba(192,240,236,0.86)]">
        学习报告
      </span>
      <span className="mt-1 block text-xs leading-5 text-[rgba(232,228,239,0.42)]">
        查看最近几次练习复盘
      </span>
    </Link>
  );
}

export function AccountMenuSavedExpressionsLink({
  onClick,
}: {
  onClick?: () => void;
}) {
  return (
    <Link
      className="mt-3 block rounded-2xl border border-[rgba(77,255,237,0.18)] bg-[rgba(77,255,237,0.025)] px-4 py-3 text-left shadow-[0_0_16px_rgba(77,255,237,0.07),inset_0_0_14px_rgba(77,255,237,0.02)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.38)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]"
      href="/expressions"
      onClick={onClick}
    >
      <span className="block text-sm text-[rgba(192,240,236,0.86)]">
        我的表达
      </span>
      <span className="mt-1 block text-xs leading-5 text-[rgba(232,228,239,0.42)]">
        保存想下次再用的说法
      </span>
    </Link>
  );
}

function getStatusLabel({
  authStatus,
  isSignedIn,
  memoryEnabled,
  trialConsumed,
  trialRemainingMs,
}: {
  authStatus: AuthStatus;
  isSignedIn: boolean;
  memoryEnabled: boolean | null;
  trialConsumed: boolean;
  trialRemainingMs: number;
}) {
  if (authStatus === "loading") {
    return "正在检查账号";
  }

  if (isSignedIn) {
    return memoryEnabled === false ? "记忆关闭" : "记忆开启";
  }

  return "登录后开始";
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
