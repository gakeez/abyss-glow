"use client";

import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
} from "react";

export type FeedbackSuggestion = {
  category: "grammar" | "wording" | "vocabulary" | "fluency";
  userText: string;
  betterText: string;
  explanationZh: string;
};

export type FeedbackShortReview = {
  starRating: 1 | 2 | 3 | 4 | 5;
  instantEvaluation: string;
};

export type FeedbackLineEdit = {
  userText: string;
  betterText: string;
  explanationZh: string;
};

export type FeedbackDetailedReview = {
  lineEdits: FeedbackLineEdit[];
  whatWorked?: string;
  whatWasRough?: string;
  suggestedImprovement?: string;
  nextPractice?: string;
  listeningFollowup?: string;
};

export type FeedbackReportModalState =
  | {
      status: "loading";
      reportUrl?: string;
      shortReview: FeedbackShortReview;
      suggestions: [];
    }
  | {
      status: "ready";
      detailedReview: FeedbackDetailedReview | null;
      reportUrl: string;
      shortReview: FeedbackShortReview;
      suggestions: FeedbackSuggestion[];
    }
  | {
      status: "failed" | "skipped";
      reportUrl?: string;
      shortReview: FeedbackShortReview;
      suggestions: [];
    };

export function FeedbackReportModal({
  onClose,
  state,
}: {
  onClose: () => void;
  state: FeedbackReportModalState;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const detailStatusText =
    state.status === "loading"
      ? "学习报告还在整理。好了以后，你可以看到评分、逐句批改和最近趋势。"
      : state.status === "ready"
        ? "学习报告好了，可以看看刚才哪里更准、更顺。"
        : "这次可用内容太少，先不硬生成学习报告。";

  useEffect(() => {
    previousActiveElementRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialogRef.current?.focus();

    return () => {
      const previousActiveElement = previousActiveElementRef.current;

      if (previousActiveElement?.isConnected) {
        previousActiveElement.focus();
      }
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== "Tab") {
      return;
    }

    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const focusableElements = getFocusableElements(dialog);
    if (!focusableElements.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    const activeElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (!activeElement || !focusableElements.includes(activeElement)) {
      event.preventDefault();
      (event.shiftKey ? lastElement : firstElement).focus();
      return;
    }

    if (event.shiftKey && activeElement === firstElement) {
      event.preventDefault();
      lastElement.focus();
      return;
    }

    if (!event.shiftKey && activeElement === lastElement) {
      event.preventDefault();
      firstElement.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[rgba(2,8,20,0.68)] px-5 py-8 backdrop-blur-[7px]">
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="transcript-scroll max-h-[calc(100dvh-64px)] w-full max-w-[420px] overflow-y-auto rounded-[24px] border border-[rgba(77,255,237,0.22)] bg-[rgba(3,13,28,0.86)] px-5 py-6 text-left shadow-[0_0_42px_rgba(77,255,237,0.13),inset_0_0_28px_rgba(77,255,237,0.04)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.42)] sm:px-6"
        onKeyDown={handleKeyDown}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="mx-auto mb-5 h-[1px] w-20 bg-[rgba(77,255,237,0.34)] shadow-[0_0_16px_rgba(77,255,237,0.32)]" />
        <div className="text-center">
          <h2 className="glow-agent text-[1.28rem] leading-[1.35]" id={titleId}>
            今天先到这里
          </h2>
        </div>

        <div className="mt-6 text-center">
          <SessionStarRating rating={state.shortReview.starRating} />
          <p className="glow-agent mt-5 text-base leading-7">
            {state.shortReview.instantEvaluation}
          </p>
        </div>

        <div className="mt-6 rounded-2xl border border-[rgba(192,240,236,0.1)] bg-[rgba(255,255,255,0.025)] px-4 py-4 shadow-[inset_0_0_18px_rgba(77,255,237,0.03)]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-[rgba(192,240,236,0.78)]">
                学习报告
              </p>
              <p className="mt-1 text-xs leading-5 text-[rgba(232,228,239,0.48)]">
                {detailStatusText}
              </p>
            </div>
            {state.status === "ready" && state.reportUrl ? (
              <a
                className="shrink-0 rounded-full border border-[rgba(77,255,237,0.24)] bg-[rgba(77,255,237,0.04)] px-4 py-2 text-xs text-[rgba(192,240,236,0.82)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.96)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]"
                href={state.reportUrl}
              >
                查看学习报告
              </a>
            ) : null}
          </div>

          {state.status === "loading" ? (
            <div className="mt-4 flex items-center gap-2 text-xs text-[rgba(192,240,236,0.56)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[rgba(77,255,237,0.72)] shadow-[0_0_12px_rgba(77,255,237,0.42)]" />
              <span>还在整理学习报告</span>
            </div>
          ) : null}
        </div>

        <button
          className="mt-7 flex w-full items-center justify-center rounded-full border border-[rgba(77,255,237,0.42)] bg-[rgba(77,255,237,0.06)] px-5 py-3 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_22px_rgba(77,255,237,0.16),inset_0_0_18px_rgba(77,255,237,0.05)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.62)] hover:text-[rgba(192,240,236,1)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.78)]"
          onClick={onClose}
          type="button"
        >
          完成
        </button>
      </div>
    </div>
  );
}

function getFocusableElements(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      [
        "button:not([disabled])",
        "a[href]",
        "input:not([disabled])",
        "select:not([disabled])",
        "textarea:not([disabled])",
        '[tabindex]:not([tabindex="-1"])',
      ].join(","),
    ),
  ).filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      element.getAttribute("aria-hidden") !== "true" &&
      element.getClientRects().length > 0,
  );
}

function SessionStarRating({ rating }: { rating: FeedbackShortReview["starRating"] }) {
  const stars = Array.from({ length: 5 }, (_, index) => index < rating);

  return (
    <div aria-label={`今天这段 ${rating} 星`} role="img">
      <p className="text-xs text-[rgba(192,240,236,0.62)]">今天这段</p>
      <div
        aria-hidden="true"
        className="mt-2 flex items-center justify-center gap-1.5 text-[22px] leading-none"
      >
        {stars.map((filled, index) => (
          <span
            className={
              filled
                ? "text-[rgba(192,240,236,0.96)] [text-shadow:0_0_10px_rgba(77,255,237,0.42),0_0_22px_rgba(77,255,237,0.18)]"
                : "text-[rgba(255,255,255,0.18)]"
            }
            key={`session-star-${index}`}
          >
            ★
          </span>
        ))}
      </div>
    </div>
  );
}
