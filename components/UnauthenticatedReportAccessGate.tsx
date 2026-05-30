"use client";

import { signIn } from "next-auth/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";

const REPORT_ACCESS_REDIRECT_SECONDS = 10;

type SearchParamsLike = {
  toString: () => string;
};

export function buildReportLoginCallbackUrl(
  pathname: string,
  searchParams?: SearchParamsLike | null,
) {
  const query = searchParams?.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function getReportAccessCountdownText(seconds: number) {
  const safeSeconds = Math.max(0, Math.ceil(seconds));
  return `${safeSeconds} 秒后回到首页`;
}

export function getNextReportAccessCountdownState(seconds: number) {
  if (seconds <= 1) {
    return {
      remainingSeconds: 0,
      shouldRedirect: true,
    };
  }

  return {
    remainingSeconds: seconds - 1,
    shouldRedirect: false,
  };
}

export function startReportAccessSignIn(
  callbackUrl: string,
  onStart: () => void,
) {
  onStart();
  return signIn("google", { callbackUrl });
}

export function UnauthenticatedReportAccessGate() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [remainingSeconds, setRemainingSeconds] = useState(
    REPORT_ACCESS_REDIRECT_SECONDS,
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const callbackUrl = useMemo(
    () => buildReportLoginCallbackUrl(pathname || "/", searchParams),
    [pathname, searchParams],
  );

  useEffect(() => {
    if (isSigningIn) {
      return;
    }

    const interval = setInterval(() => {
      setRemainingSeconds((current) => {
        const nextState = getNextReportAccessCountdownState(current);

        if (nextState.shouldRedirect) {
          clearInterval(interval);
          router.replace("/");
        }

        return nextState.remainingSeconds;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isSigningIn, router]);

  const handleBackHome = useCallback(() => {
    router.replace("/");
  }, [router]);

  const handleSignIn = useCallback(() => {
    void startReportAccessSignIn(callbackUrl, () => setIsSigningIn(true));
  }, [callbackUrl]);

  return (
    <ReportAccessShell>
      <section
        aria-labelledby="report-access-title"
        className="mx-auto w-full max-w-[460px] rounded-[28px] border border-[rgba(77,255,237,0.18)] bg-[rgba(3,13,28,0.72)] px-6 py-8 text-center shadow-[0_0_34px_rgba(77,255,237,0.1),inset_0_0_22px_rgba(77,255,237,0.035)]"
      >
        <p className="text-xs text-[rgba(192,240,236,0.52)]">
          abyss glow
        </p>
        <h1
          className="glow-agent mt-4 text-[1.65rem] leading-snug tracking-normal"
          id="report-access-title"
        >
          登录后才能查看学习报告
        </h1>
        <p className="mx-auto mt-4 max-w-[340px] text-sm leading-7 text-[rgba(232,228,239,0.58)]">
          学习报告会跟随你的账号保存。请先回到首页登录。
        </p>
        <p
          aria-live="polite"
          className="mt-5 text-sm text-[rgba(192,240,236,0.72)]"
        >
          {getReportAccessCountdownText(remainingSeconds)}
        </p>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            className="min-h-11 rounded-full border border-[rgba(77,255,237,0.42)] bg-[rgba(77,255,237,0.035)] px-5 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_18px_rgba(77,255,237,0.12)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.64)] focus-visible:outline-none focus-visible:border-[rgba(192,240,236,0.96)]"
            onClick={handleBackHome}
            type="button"
          >
            回到首页
          </button>
          <button
            className="min-h-11 rounded-full border border-[rgba(192,240,236,0.16)] px-5 text-sm text-[rgba(232,228,239,0.64)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.88)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.64)]"
            onClick={handleSignIn}
            type="button"
          >
            登录
          </button>
        </div>
      </section>
    </ReportAccessShell>
  );
}

export function UnauthenticatedExpressionAccessGate() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [remainingSeconds, setRemainingSeconds] = useState(
    REPORT_ACCESS_REDIRECT_SECONDS,
  );
  const [isSigningIn, setIsSigningIn] = useState(false);
  const callbackUrl = useMemo(
    () => buildReportLoginCallbackUrl(pathname || "/", searchParams),
    [pathname, searchParams],
  );

  useEffect(() => {
    if (isSigningIn) {
      return;
    }

    const interval = setInterval(() => {
      setRemainingSeconds((current) => {
        const nextState = getNextReportAccessCountdownState(current);

        if (nextState.shouldRedirect) {
          clearInterval(interval);
          router.replace("/");
        }

        return nextState.remainingSeconds;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isSigningIn, router]);

  const handleBackHome = useCallback(() => {
    router.replace("/");
  }, [router]);

  const handleSignIn = useCallback(() => {
    void startReportAccessSignIn(callbackUrl, () => setIsSigningIn(true));
  }, [callbackUrl]);

  return (
    <ReportAccessShell>
      <section
        aria-labelledby="expression-access-title"
        className="mx-auto w-full max-w-[460px] rounded-[28px] border border-[rgba(77,255,237,0.18)] bg-[rgba(3,13,28,0.72)] px-6 py-8 text-center shadow-[0_0_34px_rgba(77,255,237,0.1),inset_0_0_22px_rgba(77,255,237,0.035)]"
      >
        <p className="text-xs text-[rgba(192,240,236,0.52)]">
          abyss glow
        </p>
        <h1
          className="glow-agent mt-4 text-[1.65rem] leading-snug tracking-normal"
          id="expression-access-title"
        >
          登录后才能保存表达
        </h1>
        <p className="mx-auto mt-4 max-w-[340px] text-sm leading-7 text-[rgba(232,228,239,0.58)]">
          请先回到首页登录。
        </p>
        <p
          aria-live="polite"
          className="mt-5 text-sm text-[rgba(192,240,236,0.72)]"
        >
          {getReportAccessCountdownText(remainingSeconds)}
        </p>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            className="min-h-11 rounded-full border border-[rgba(77,255,237,0.42)] bg-[rgba(77,255,237,0.035)] px-5 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_18px_rgba(77,255,237,0.12)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.64)] focus-visible:outline-none focus-visible:border-[rgba(192,240,236,0.96)]"
            onClick={handleBackHome}
            type="button"
          >
            回到首页
          </button>
          <button
            className="min-h-11 rounded-full border border-[rgba(192,240,236,0.16)] px-5 text-sm text-[rgba(232,228,239,0.64)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.88)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.64)]"
            onClick={handleSignIn}
            type="button"
          >
            登录
          </button>
        </div>
      </section>
    </ReportAccessShell>
  );
}

export function ReportAccessChecking() {
  return (
    <ReportAccessShell>
      <section className="mx-auto w-full max-w-[420px] rounded-[28px] border border-[rgba(77,255,237,0.14)] bg-[rgba(3,13,28,0.62)] px-6 py-7 text-center shadow-[0_0_28px_rgba(77,255,237,0.08),inset_0_0_18px_rgba(77,255,237,0.025)]">
        <p className="text-xs text-[rgba(192,240,236,0.48)]">
          abyss glow
        </p>
        <p className="glow-agent mt-4 text-base leading-7">
          正在检查账号
        </p>
      </section>
    </ReportAccessShell>
  );
}

function ReportAccessShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex h-dvh overflow-hidden bg-[#020814] px-5 text-[rgba(232,228,239,0.78)]">
      <div className="pointer-events-none fixed left-[16%] top-[14%] h-1.5 w-1.5 rounded-full bg-[#FFE4A0] opacity-60 shadow-[0_0_10px_rgba(255,228,160,0.55)]" />
      <div className="pointer-events-none fixed right-[20%] top-[34%] h-1 w-1 rounded-full bg-[#FFE4A0] opacity-50 shadow-[0_0_8px_rgba(255,228,160,0.45)]" />
      <div className="relative z-10 flex min-h-full w-full items-center justify-center">
        {children}
      </div>
    </main>
  );
}
