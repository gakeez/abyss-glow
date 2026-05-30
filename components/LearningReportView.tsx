"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type {
  CoachReportV2KeyEpisode,
  ConversationFeedbackReport,
  FeedbackDimensionKey,
  FeedbackReportTrend,
  FeedbackStarRating,
} from "@/lib/post-session-feedback-report";
import {
  buildReportPracticeSeed,
  clearReportPracticeSeed,
  writeReportPracticeSeed,
  type ReportPracticeSeed,
} from "../lib/report-practice-seed";
import {
  buildSavableExpressionCandidate,
  type SavedExpressionListItem,
} from "../lib/saved-expressions";
import { isCoachReportV2 } from "../lib/post-session-feedback-report";

export type LearningReportViewModel = {
  conversationId: string;
  status: "pending" | "running" | "ready" | "failed" | "skipped";
  report: ConversationFeedbackReport | null;
  trend: FeedbackReportTrend;
  errorText: string | null;
  updatedAt: number | null;
};

const DIMENSION_LABELS: Record<FeedbackDimensionKey, string> = {
  accuracy: "准确度",
  fluency: "流畅度",
  interaction: "互动接话",
  scenarioFit: "场景贴合",
};

const DIMENSION_ORDER: FeedbackDimensionKey[] = [
  "fluency",
  "accuracy",
  "scenarioFit",
  "interaction",
];

export function LearningReportView({
  onBackHref = "/",
  reportState,
}: {
  onBackHref?: string;
  reportState: LearningReportViewModel;
}) {
  const report = reportState.report;

  return (
    <main className="transcript-scroll relative h-dvh overflow-x-hidden overflow-y-auto bg-[#020814] px-5 pb-8 text-[rgba(232,228,239,0.78)]">
      <div className="pointer-events-none fixed left-[18%] top-[12%] h-1.5 w-1.5 rounded-full bg-[#FFE4A0] opacity-60 shadow-[0_0_10px_rgba(255,228,160,0.55)]" />
      <div className="pointer-events-none fixed right-[22%] top-[34%] h-1 w-1 rounded-full bg-[#FFE4A0] opacity-50 shadow-[0_0_8px_rgba(255,228,160,0.45)]" />
      <ReportPageTopBar onBackHref={onBackHref} />
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
        <header className="pt-7 text-center">
          <h1 className="glow-agent text-2xl leading-snug">
            今天的学习报告
          </h1>
        </header>

        {reportState.status !== "ready" || !report ? (
          <ReportSection>
            <p className="glow-agent text-base leading-7">
              {getStatusText(reportState)}
            </p>
            <a
              className="mt-5 inline-flex rounded-full border border-[rgba(77,255,237,0.32)] px-5 py-3 text-sm text-[rgba(192,240,236,0.9)] shadow-[0_0_18px_rgba(77,255,237,0.12)]"
              href={onBackHref}
              onClick={() => clearReportPracticeSeed()}
            >
              回到练习
            </a>
          </ReportSection>
        ) : isCoachReportV2(report) ? (
          <CoachReportV2Content
            conversationId={reportState.conversationId}
            report={report}
            onBackHref={onBackHref}
          />
        ) : (
          <>
            <ReportSection>
              <p className="text-xs text-[rgba(192,240,236,0.58)]">
                本轮总评
              </p>
              <div className="mt-3">
                <StarRow rating={report.overallStars ?? 3} />
              </div>
              <p className="glow-agent mt-5 text-base leading-7">
                {report.coachSummary ??
                  report.whatWorked ??
                  "这次已经完成了一轮开口练习，报告会帮你把下一步看清楚。"}
              </p>
            </ReportSection>

            <ReportSection title="四个维度">
              <div className="space-y-4">
                {DIMENSION_ORDER.map((key) => {
                  const dimension = report.dimensionRatings?.[key];
                  return (
                    <div className="border-b border-[rgba(192,240,236,0.08)] pb-4 last:border-b-0 last:pb-0" key={key}>
                      <div className="flex items-center justify-between gap-4">
                        <p className="text-sm text-[rgba(192,240,236,0.78)]">
                          {DIMENSION_LABELS[key]}
                        </p>
                        <StarRow rating={dimension?.stars ?? 3} small />
                      </div>
                      <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.62)]">
                        {dimension?.summary ?? "这项还需要更多练习记录来判断。"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </ReportSection>

            <ReportSection title="最近趋势">
              <p className="text-sm leading-6 text-[rgba(232,228,239,0.72)]">
                {reportState.trend.summary}
              </p>
              {reportState.trend.reportCount > 0 ? (
                <p className="mt-3 text-xs text-[rgba(192,240,236,0.5)]">
                  最近 {reportState.trend.reportCount} 次平均{" "}
                  {reportState.trend.averageStars?.toFixed(1)} 星
                </p>
              ) : null}
            </ReportSection>

            <ReportSection title="做得好的地方">
              <TextList
                fallback={report.whatWorked ? [report.whatWorked] : []}
                items={report.strengths}
              />
            </ReportSection>

            <ReportSection title="需要改进的地方">
              <TextList
                fallback={report.whatWasRough ? [report.whatWasRough] : []}
                items={report.improvementAreas}
              />
            </ReportSection>

            {report.lineEdits?.length ? (
              <ReportSection title="逐句批改">
                <div className="space-y-5">
                  {report.lineEdits.map((lineEdit, index) => (
                    <div key={`${lineEdit.userText}-${index}`}>
                      <p className="text-sm leading-6 text-[rgba(232,228,239,0.48)]">
                        原句：{lineEdit.userText}
                      </p>
                      <p className="mt-2 text-base leading-7 text-[rgba(232,228,239,0.9)]">
                        建议：{lineEdit.betterText}
                      </p>
                      <p className="mt-2 text-sm leading-6 text-[rgba(192,240,236,0.7)]">
                        {lineEdit.explanationZh}
                      </p>
                    </div>
                  ))}
                </div>
              </ReportSection>
            ) : null}

            <ReportSection title="下次训练">
              <p className="text-sm leading-6 text-[rgba(232,228,239,0.72)]">
                {report.nextDrill ??
                  report.suggestedImprovement ??
                  report.nextPractice ??
                  "下次继续从一个真实场景开始，先把第一句话说出来。"}
              </p>
            </ReportSection>

            <a
              className="mb-4 flex w-full items-center justify-center rounded-full border border-[rgba(77,255,237,0.36)] bg-[rgba(77,255,237,0.05)] px-5 py-3 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_22px_rgba(77,255,237,0.14),inset_0_0_18px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.58)]"
              href={onBackHref}
              onClick={() => clearReportPracticeSeed()}
            >
              回到练习
            </a>
          </>
        )}
      </div>
    </main>
  );
}

function CoachReportV2Content({
  conversationId,
  onBackHref,
  report,
}: {
  conversationId: string;
  onBackHref: string;
  report: ConversationFeedbackReport;
}) {
  const isThinReport =
    !report.keyEpisodes?.length && !report.takeawayExpressions?.length;
  const practiceSeed = buildReportPracticeSeed({ conversationId, report });

  return (
    <>
      {isThinReport ? (
        <p className="mx-auto max-w-[500px] text-center text-sm leading-6 text-[rgba(232,228,239,0.54)]">
          这次内容还不多，我先帮你抓一个下一轮能马上练的动作。
        </p>
      ) : null}

      {report.sessionWin ? (
        <ReportSection title="你这轮已经做成了什么">
          <p className="glow-agent text-base leading-7">
            {report.sessionWin.title}
          </p>
          <p className="mt-3 text-sm leading-6 text-[rgba(232,228,239,0.68)]">
            {report.sessionWin.detailZh}
          </p>
        </ReportSection>
      ) : null}

      {report.primaryFocus ? (
        <ReportSection title="下次先改这一件">
          <p className="text-base leading-7 text-[rgba(232,228,239,0.88)]">
            {report.primaryFocus.title}
          </p>
          {report.primaryFocus.reasonZh ? (
            <p className="mt-3 text-sm leading-6 text-[rgba(232,228,239,0.62)]">
              {report.primaryFocus.reasonZh}
            </p>
          ) : null}
          {report.primaryFocus.targetExpression ? (
            <p className="glow-agent mt-4 break-words text-base leading-7">
              {report.primaryFocus.targetExpression}
            </p>
          ) : null}
        </ReportSection>
      ) : null}

      {report.keyEpisodes?.length ? (
        <ReportSection title="关键片段">
          <div className="space-y-5">
            {report.keyEpisodes.map((episode, index) => (
              <KeyEpisodeView
                episode={episode}
                key={`${episode.kind}-${episode.userText ?? episode.pattern ?? index}`}
              />
            ))}
          </div>
        </ReportSection>
      ) : null}

      {report.takeawayExpressions?.length ? (
        <TakeawayExpressionsSection
          conversationId={conversationId}
          expressions={report.takeawayExpressions}
        />
      ) : null}

      {report.nextMicroTask ? (
        <ReportSection title="下一轮只练这一件">
          <p className="text-base leading-7 text-[rgba(232,228,239,0.88)]">
            {report.nextMicroTask.title}
          </p>
          <p className="mt-3 text-sm leading-6 text-[rgba(232,228,239,0.64)]">
            {report.nextMicroTask.instructionZh}
          </p>
          {report.nextMicroTask.successCriteria.length ? (
            <div className="mt-4 space-y-2">
              <p className="text-xs text-[rgba(192,240,236,0.58)]">
                完成标准
              </p>
              {report.nextMicroTask.successCriteria.map((criterion, index) => (
                <p
                  className="text-sm leading-6 text-[rgba(232,228,239,0.7)]"
                  key={`${criterion}-${index}`}
                >
                  {criterion}
                </p>
              ))}
            </div>
          ) : null}
        </ReportSection>
      ) : null}

      <a
        className="mb-4 flex w-full items-center justify-center rounded-full border border-[rgba(77,255,237,0.36)] bg-[rgba(77,255,237,0.05)] px-5 py-3 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_22px_rgba(77,255,237,0.14),inset_0_0_18px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.58)]"
        href={onBackHref}
        onClick={() => handleReportPracticeSeedClick(practiceSeed)}
      >
        {practiceSeed ? "练这一件" : "回到练习"}
      </a>
    </>
  );
}

type SavedExpressionsPayload = {
  expressions?: SavedExpressionListItem[];
  limit?: number;
  error?: string;
};

type SaveExpressionPayload = {
  expression?: SavedExpressionListItem;
  error?: string;
};

type TakeawayExpression = NonNullable<
  ConversationFeedbackReport["takeawayExpressions"]
>[number];

function TakeawayExpressionsSection({
  conversationId,
  expressions,
}: {
  conversationId: string;
  expressions: TakeawayExpression[];
}) {
  const [savedByIndex, setSavedByIndex] = useState<
    Record<number, SavedExpressionListItem>
  >({});
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const savableByIndex = useMemo(
    () =>
      expressions.map((expression) =>
        buildSavableExpressionCandidate(expression),
      ),
    [expressions],
  );
  const hasSavableExpression = savableByIndex.some(Boolean);

  useEffect(() => {
    let cancelled = false;

    async function loadSavedExpressions() {
      try {
        const response = await fetch(
          `/api/expressions?sourceConversationId=${encodeURIComponent(conversationId)}`,
        );
        const payload = (await response.json().catch(() => null)) as
          | SavedExpressionsPayload
          | null;

        if (!response.ok || !Array.isArray(payload?.expressions)) {
          return;
        }

        if (!cancelled) {
          setSavedByIndex(
            Object.fromEntries(
              payload.expressions.map((expression) => [
                expression.sourceExpressionIndex,
                expression,
              ]),
            ),
          );
        }
      } catch {
        // 保存状态读不到时，不影响报告阅读。
      }
    }

    void loadSavedExpressions();

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const handleSave = async (expressionIndex: number) => {
    setSavingIndex(expressionIndex);
    setRowErrors((current) => ({ ...current, [expressionIndex]: "" }));

    try {
      const response = await fetch("/api/expressions", {
        body: JSON.stringify({ conversationId, expressionIndex }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as
        | SaveExpressionPayload
        | null;

      if (!response.ok || !payload?.expression) {
        throw new Error(payload?.error ?? "刚才没保存上，稍后再试。");
      }

      setSavedByIndex((current) => ({
        ...current,
        [payload.expression!.sourceExpressionIndex]: payload.expression!,
      }));
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [expressionIndex]: getReportActionError(
          error,
          "刚才没保存上，稍后再试。",
        ),
      }));
    } finally {
      setSavingIndex(null);
    }
  };

  const handleUnsave = async (expressionIndex: number) => {
    const savedExpression = savedByIndex[expressionIndex];

    if (!savedExpression) {
      return;
    }

    setSavingIndex(expressionIndex);
    setRowErrors((current) => ({ ...current, [expressionIndex]: "" }));

    try {
      const response = await fetch(
        `/api/expressions/${encodeURIComponent(savedExpression.id)}`,
        { method: "DELETE" },
      );
      const payload = (await response.json().catch(() => null)) as
        | { deleted?: boolean; error?: string }
        | null;

      if (!response.ok || !payload?.deleted) {
        throw new Error(payload?.error ?? "刚才没删掉，稍后再试。");
      }

      setSavedByIndex((current) => {
        const next = { ...current };
        delete next[expressionIndex];
        return next;
      });
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [expressionIndex]: getReportActionError(
          error,
          "刚才没删掉，稍后再试。",
        ),
      }));
    } finally {
      setSavingIndex(null);
    }
  };

  return (
    <ReportSection title="带走这 3 句">
      <div className="space-y-4">
        {expressions.map((expression, index) => {
          const savedExpression = savedByIndex[index];
          const isSaving = savingIndex === index;
          const isSavable = Boolean(savableByIndex[index]);
          const rowError = rowErrors[index];

          return (
            <div
              className="border-b border-[rgba(192,240,236,0.08)] pb-4 last:border-b-0 last:pb-0"
              key={`${expression.phrase}-${index}`}
            >
              <p className="glow-agent break-words text-base leading-7">
                {expression.phrase}
              </p>
              <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.58)]">
                {expression.usageZh}
              </p>
              <div className="mt-3 flex min-h-11 flex-wrap items-center gap-3">
                {!isSavable ? (
                  <span className="text-sm text-[rgba(232,228,239,0.42)]">
                    这句先不保存
                  </span>
                ) : savedExpression ? (
                  <>
                    <span className="text-sm text-[rgba(192,240,236,0.76)]">
                      已保存
                    </span>
                    <button
                      className="min-h-11 rounded-full border border-[rgba(192,240,236,0.14)] px-4 text-sm text-[rgba(232,228,239,0.56)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.36)] hover:text-[rgba(192,240,236,0.84)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.6)] disabled:cursor-not-allowed disabled:opacity-45"
                      disabled={isSaving}
                      onClick={() => void handleUnsave(index)}
                      type="button"
                    >
                      {isSaving ? "正在取消" : "取消保存"}
                    </button>
                  </>
                ) : (
                  <button
                    className="min-h-11 rounded-full border border-[rgba(77,255,237,0.22)] px-4 text-sm text-[rgba(192,240,236,0.78)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.94)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.64)] disabled:cursor-not-allowed disabled:opacity-45"
                    disabled={isSaving}
                    onClick={() => void handleSave(index)}
                    type="button"
                  >
                    {isSaving ? "正在保存" : "保存这句"}
                  </button>
                )}
              </div>
              {rowError ? (
                <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.52)]">
                  {rowError}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      {hasSavableExpression ? (
        <a
          className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[rgba(77,255,237,0.22)] px-4 text-sm text-[rgba(192,240,236,0.78)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.42)] hover:text-[rgba(192,240,236,0.92)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.62)]"
          href="/expressions"
        >
          查看我的表达
        </a>
      ) : null}
    </ReportSection>
  );
}

function handleReportPracticeSeedClick(practiceSeed: ReportPracticeSeed | null) {
  if (practiceSeed) {
    writeReportPracticeSeed(practiceSeed);
    return;
  }

  clearReportPracticeSeed();
}

function KeyEpisodeView({ episode }: { episode: CoachReportV2KeyEpisode }) {
  const label =
    episode.kind === "keep"
      ? "保留"
      : episode.kind === "improve"
        ? "可以更自然"
        : "先练这个模式";

  return (
    <div className="border-b border-[rgba(192,240,236,0.08)] pb-5 last:border-b-0 last:pb-0">
      <p className="text-xs text-[rgba(192,240,236,0.58)]">{label}</p>
      {episode.userText ? (
        <p className="mt-3 break-words text-sm leading-6 text-[rgba(232,228,239,0.56)]">
          你说：{episode.userText}
        </p>
      ) : null}
      {episode.pattern ? (
        <p className="glow-agent mt-3 break-words text-base leading-7">
          {episode.pattern}
        </p>
      ) : null}
      {episode.betterText ? (
        <p className="mt-3 break-words text-base leading-7 text-[rgba(232,228,239,0.88)]">
          下次说：{episode.betterText}
        </p>
      ) : null}
      <p className="mt-3 text-sm leading-6 text-[rgba(192,240,236,0.68)]">
        {episode.explanationZh}
      </p>
    </div>
  );
}

function ReportPageTopBar({ onBackHref }: { onBackHref: string }) {
  return (
    <header
      aria-label="报告页顶部栏"
      className="sticky top-0 z-10 -mx-5 bg-[#020814]/82 px-5 py-4 backdrop-blur-[16px]"
    >
      <div className="mx-auto flex w-full max-w-[560px] items-center justify-between gap-4">
        <span className="glow-agent shrink-0 text-[1.05rem] font-medium tracking-normal">
          abyss glow
        </span>
        <a
          className="flex min-h-11 items-center rounded-full border border-[rgba(77,255,237,0.3)] bg-[rgba(77,255,237,0.04)] px-4 text-sm text-[rgba(192,240,236,0.86)] shadow-[0_0_18px_rgba(77,255,237,0.1),inset_0_0_14px_rgba(77,255,237,0.025)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.5)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.68)]"
          href={onBackHref}
          onClick={() => clearReportPracticeSeed()}
        >
          回到练习
        </a>
      </div>
    </header>
  );
}

function ReportSection({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  return (
    <section className="rounded-[24px] border border-[rgba(77,255,237,0.18)] bg-[rgba(3,13,28,0.72)] p-5 shadow-[0_0_30px_rgba(77,255,237,0.09),inset_0_0_22px_rgba(77,255,237,0.035)]">
      {title ? (
        <h2 className="mb-4 text-sm text-[rgba(77,255,237,0.76)]">{title}</h2>
      ) : null}
      {children}
    </section>
  );
}

function TextList({
  fallback,
  items,
}: {
  fallback: string[];
  items?: string[];
}) {
  const values = items?.length ? items : fallback;

  if (!values.length) {
    return (
      <p className="text-sm leading-6 text-[rgba(232,228,239,0.58)]">
        这次记录还不够多，先不硬写结论。
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {values.map((item, index) => (
        <p className="text-sm leading-6 text-[rgba(232,228,239,0.72)]" key={`${item}-${index}`}>
          {item}
        </p>
      ))}
    </div>
  );
}

function StarRow({
  rating,
  small = false,
}: {
  rating: FeedbackStarRating;
  small?: boolean;
}) {
  const stars = Array.from({ length: 5 }, (_, index) => index < rating);

  return (
    <div
      aria-label={`${rating} 星`}
      className={`flex items-center ${small ? "gap-1 text-base" : "justify-center gap-2 text-2xl"}`}
      role="img"
    >
      {stars.map((filled, index) => (
        <span
          aria-hidden="true"
          className={
            filled
              ? "text-[rgba(192,240,236,0.96)] [text-shadow:0_0_10px_rgba(77,255,237,0.42),0_0_22px_rgba(77,255,237,0.18)]"
              : "text-[rgba(255,255,255,0.18)]"
          }
          key={`learning-report-star-${index}`}
        >
          ★
        </span>
      ))}
    </div>
  );
}

function getStatusText(reportState: LearningReportViewModel) {
  if (reportState.status === "failed") {
    return "这次学习报告没有生成成功。你可以先回去继续练，下一轮再看。";
  }

  if (reportState.status === "skipped") {
    return "这次可用内容太少，先不硬生成学习报告。";
  }

  return "学习报告还在整理。稍后回来这里就能看到。";
}

function getReportActionError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
