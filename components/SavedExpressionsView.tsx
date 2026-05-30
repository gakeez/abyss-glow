"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  buildReportPracticeSeedFromSavedExpression,
  formatSavedExpressionDate,
  SAVED_EXPRESSIONS_LIMIT,
  type SavedExpressionListItem,
} from "../lib/saved-expressions";
import { writeReportPracticeSeed } from "../lib/report-practice-seed";

export function SavedExpressionsView({
  errorText,
  expressions,
  isLoading = false,
  onDeleteExpression,
}: {
  errorText?: string | null;
  expressions: SavedExpressionListItem[];
  isLoading?: boolean;
  onDeleteExpression?: (expressionId: string) => Promise<void>;
}) {
  const [localExpressions, setLocalExpressions] = useState(expressions);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    setLocalExpressions(expressions);
  }, [expressions]);

  const handlePracticeExpression = (expression: SavedExpressionListItem) => {
    writeReportPracticeSeed(buildReportPracticeSeedFromSavedExpression(expression));
    window.location.href = "/";
  };

  const handleDelete = async (expressionId: string) => {
    if (!onDeleteExpression) {
      return;
    }

    setDeletingId(expressionId);
    setDeleteError("");

    try {
      await onDeleteExpression(expressionId);
      setLocalExpressions((current) =>
        current.filter((expression) => expression.id !== expressionId),
      );
      setConfirmingId(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error && error.message
          ? error.message
          : "刚才没删掉，稍后再试。",
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="transcript-scroll relative h-dvh overflow-x-hidden overflow-y-auto bg-[#020814] px-5 pb-8 text-[rgba(232,228,239,0.78)]">
      <div className="pointer-events-none fixed left-[16%] top-[14%] h-1.5 w-1.5 rounded-full bg-[#FFE4A0] opacity-60 shadow-[0_0_10px_rgba(255,228,160,0.55)]" />
      <div className="pointer-events-none fixed right-[20%] top-[32%] h-1 w-1 rounded-full bg-[#FFE4A0] opacity-50 shadow-[0_0_8px_rgba(255,228,160,0.45)]" />

      <ExpressionsTopBar />

      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
        <header className="pt-7 text-center">
          <h1 className="glow-agent text-2xl leading-snug">我的表达</h1>
          <p className="mx-auto mt-3 max-w-[390px] text-sm leading-6 text-[rgba(232,228,239,0.52)]">
            这些是你主动保存、想下次再带进对话的说法。
          </p>
        </header>

        {isLoading ? (
          <ExpressionSurface>
            <p className="glow-agent text-base leading-7">
              正在读取我的表达
            </p>
          </ExpressionSurface>
        ) : errorText ? (
          <ExpressionSurface>
            <p className="glow-agent text-base leading-7">
              暂时无法读取我的表达。
            </p>
            <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.52)]">
              稍后再来，或者先回去继续练。
            </p>
            <BackToPracticeLink />
          </ExpressionSurface>
        ) : localExpressions.length ? (
          <section className="space-y-4" aria-label="已保存表达">
            {localExpressions.map((expression) => (
              <SavedExpressionRow
                confirmingId={confirmingId}
                deletingId={deletingId}
                expression={expression}
                key={expression.id}
                onCancelDelete={() => setConfirmingId(null)}
                onConfirmDelete={() => void handleDelete(expression.id)}
                onDelete={() => setConfirmingId(expression.id)}
                onPractice={() => handlePracticeExpression(expression)}
              />
            ))}
          </section>
        ) : (
          <ExpressionSurface>
            <p className="glow-agent text-base leading-7">
              还没有保存表达。
            </p>
            <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.56)]">
              看完一份学习报告后，可以把想下次再用的一句留下来。
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <a
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-[rgba(77,255,237,0.34)] px-5 text-sm text-[rgba(192,240,236,0.9)] shadow-[0_0_18px_rgba(77,255,237,0.1)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.52)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.72)]"
                href="/reports"
              >
                查看学习报告
              </a>
              <BackToPracticeLink />
            </div>
          </ExpressionSurface>
        )}

        {localExpressions.length >= SAVED_EXPRESSIONS_LIMIT ? (
          <p className="text-center text-sm leading-6 text-[rgba(232,228,239,0.5)]">
            保存到 20 句了，先删掉一条再保存。
          </p>
        ) : null}
        {deleteError ? (
          <p className="text-center text-sm leading-6 text-[rgba(232,228,239,0.52)]">
            {deleteError}
          </p>
        ) : null}
      </div>
    </main>
  );
}

function SavedExpressionRow({
  confirmingId,
  deletingId,
  expression,
  onCancelDelete,
  onConfirmDelete,
  onDelete,
  onPractice,
}: {
  confirmingId: string | null;
  deletingId: string | null;
  expression: SavedExpressionListItem;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onDelete: () => void;
  onPractice: () => void;
}) {
  const isConfirming = confirmingId === expression.id;
  const isDeleting = deletingId === expression.id;

  return (
    <article className="rounded-[24px] border border-[rgba(77,255,237,0.16)] bg-[rgba(3,13,28,0.72)] p-5 shadow-[0_0_28px_rgba(77,255,237,0.08),inset_0_0_22px_rgba(77,255,237,0.03)]">
      <p className="glow-agent break-words text-base leading-7">
        {expression.phrase}
      </p>
      <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.58)]">
        {expression.usageZh}
      </p>
      <p className="mt-4 text-xs leading-5 text-[rgba(232,228,239,0.4)]">
        来源：{expression.sourceScenarioLabel}
      </p>
      <p className="mt-1 text-xs leading-5 text-[rgba(232,228,239,0.34)]">
        保存于 {formatSavedExpressionDate(expression.createdAt)}
      </p>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          className="min-h-11 rounded-full border border-[rgba(77,255,237,0.32)] px-5 text-sm text-[rgba(192,240,236,0.9)] shadow-[0_0_18px_rgba(77,255,237,0.1)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.54)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.72)]"
          onClick={onPractice}
          type="button"
        >
          练这句
        </button>
        {isConfirming ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span className="text-sm text-[rgba(232,228,239,0.58)]">
              不再保存这句？
            </span>
            <button
              className="min-h-11 rounded-full border border-[rgba(192,240,236,0.18)] px-4 text-sm text-[rgba(232,228,239,0.66)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.38)] hover:text-[rgba(192,240,236,0.86)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.6)] disabled:cursor-not-allowed disabled:opacity-45"
              disabled={isDeleting}
              onClick={onConfirmDelete}
              type="button"
            >
              {isDeleting ? "正在删除" : "确认删除"}
            </button>
            <button
              className="min-h-11 rounded-full border border-[rgba(192,240,236,0.12)] px-4 text-sm text-[rgba(232,228,239,0.48)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.3)] hover:text-[rgba(192,240,236,0.78)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.52)]"
              onClick={onCancelDelete}
              type="button"
            >
              先留着
            </button>
          </div>
        ) : (
          <button
            className="min-h-11 rounded-full border border-[rgba(192,240,236,0.14)] px-5 text-sm text-[rgba(232,228,239,0.52)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.34)] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.56)]"
            onClick={onDelete}
            type="button"
          >
            删除
          </button>
        )}
      </div>
    </article>
  );
}

function ExpressionsTopBar() {
  return (
    <header
      aria-label="表达页顶部栏"
      className="sticky top-0 z-10 -mx-5 bg-[#020814]/82 px-5 py-4 backdrop-blur-[16px]"
    >
      <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-4">
        <span className="glow-agent shrink-0 text-[1.05rem] font-medium tracking-normal">
          abyss glow
        </span>
        <a
          className="flex min-h-11 items-center rounded-full border border-[rgba(77,255,237,0.3)] bg-[rgba(77,255,237,0.04)] px-4 text-sm text-[rgba(192,240,236,0.86)] shadow-[0_0_18px_rgba(77,255,237,0.1),inset_0_0_14px_rgba(77,255,237,0.025)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.5)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.68)]"
          href="/"
        >
          回到练习
        </a>
      </div>
    </header>
  );
}

function ExpressionSurface({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-[24px] border border-[rgba(77,255,237,0.18)] bg-[rgba(3,13,28,0.72)] p-5 text-center shadow-[0_0_30px_rgba(77,255,237,0.09),inset_0_0_22px_rgba(77,255,237,0.035)]">
      {children}
    </section>
  );
}

function BackToPracticeLink() {
  return (
    <a
      className="inline-flex min-h-11 items-center justify-center rounded-full border border-[rgba(77,255,237,0.24)] px-5 text-sm text-[rgba(192,240,236,0.78)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.44)] hover:text-[rgba(192,240,236,0.92)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.64)]"
      href="/"
    >
      回到练习
    </a>
  );
}
