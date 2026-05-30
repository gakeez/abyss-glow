import type { ReactNode } from "react";

export type LearningReportListStatus =
  | "pending"
  | "running"
  | "ready"
  | "failed"
  | "skipped";

export type LearningReportListItem = {
  conversationId: string;
  status: LearningReportListStatus;
  updatedAt: number;
  overallStars: number | null;
  summary: string;
  scenarioLabel: string;
  errorText: string | null;
};

export function LearningReportListView({
  errorText,
  isLoading = false,
  reports,
}: {
  errorText?: string | null;
  isLoading?: boolean;
  reports: LearningReportListItem[];
}) {
  return (
    <main className="transcript-scroll relative h-dvh overflow-x-hidden overflow-y-auto bg-[#020814] px-5 pb-8 text-[rgba(232,228,239,0.78)]">
      <div className="pointer-events-none fixed left-[16%] top-[14%] h-1.5 w-1.5 rounded-full bg-[#FFE4A0] opacity-60 shadow-[0_0_10px_rgba(255,228,160,0.55)]" />
      <div className="pointer-events-none fixed right-[20%] top-[32%] h-1 w-1 rounded-full bg-[#FFE4A0] opacity-50 shadow-[0_0_8px_rgba(255,228,160,0.45)]" />

      <ReportPageTopBar />

      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
        <header className="pt-7 text-center">
          <h1 className="glow-agent text-2xl leading-snug">
            学习报告
          </h1>
          <p className="mx-auto mt-3 max-w-[380px] text-sm leading-6 text-[rgba(232,228,239,0.52)]">
            最近几次练习，我会帮你整理成可以回看的反馈。
          </p>
        </header>

        {isLoading ? (
          <ReportListSurface>
            <p className="glow-agent text-base leading-7">
              正在找最近的学习报告
            </p>
          </ReportListSurface>
        ) : errorText ? (
          <ReportListSurface>
            <p className="glow-agent text-base leading-7">
              暂时无法读取学习报告。
            </p>
            <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.52)]">
              {errorText}
            </p>
            <BackToPracticeLink />
          </ReportListSurface>
        ) : reports.length ? (
          <section className="space-y-4" aria-label="最近练习">
            {reports.map((report) => (
              <ReportListItemView
                key={report.conversationId}
                report={report}
              />
            ))}
          </section>
        ) : (
          <ReportListSurface>
            <p className="glow-agent text-base leading-7">
              还没有学习报告。完成一轮对话后，我会帮你整理。
            </p>
            <BackToPracticeLink />
          </ReportListSurface>
        )}

        {reports.length ? <BackToPracticeLink /> : null}
      </div>
    </main>
  );
}

function ReportPageTopBar() {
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
          href="/"
        >
          回到练习
        </a>
      </div>
    </header>
  );
}

function ReportListItemView({
  report,
}: {
  report: LearningReportListItem;
}) {
  const href = `/reports/${encodeURIComponent(report.conversationId)}`;
  const statusText = getReportStatusText(report.status);
  const overallStars = report.status === "ready" ? report.overallStars : null;

  return (
    <a
      className="block rounded-[24px] border border-[rgba(77,255,237,0.16)] bg-[rgba(3,13,28,0.72)] p-5 shadow-[0_0_28px_rgba(77,255,237,0.08),inset_0_0_22px_rgba(77,255,237,0.03)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.3)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.54)]"
      href={href}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-[rgba(192,240,236,0.5)]">
            {formatReportTime(report.updatedAt)}
          </p>
          <h2 className="mt-2 text-base leading-7 text-[rgba(192,240,236,0.86)]">
            {report.scenarioLabel}
          </h2>
        </div>
        <span className="shrink-0 rounded-full border border-[rgba(192,240,236,0.12)] px-3 py-1 text-xs text-[rgba(232,228,239,0.56)]">
          {statusText}
        </span>
      </div>

      {overallStars != null ? (
        <StarRow rating={overallStars} />
      ) : null}

      <p className="mt-4 text-sm leading-6 text-[rgba(232,228,239,0.66)]">
        {report.summary}
      </p>

      <p className="mt-4 text-sm text-[rgba(192,240,236,0.78)]">
        {report.status === "ready" ? "查看报告" : "查看状态"}
      </p>
    </a>
  );
}

function ReportListSurface({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-[24px] border border-[rgba(77,255,237,0.18)] bg-[rgba(3,13,28,0.72)] p-5 text-center shadow-[0_0_30px_rgba(77,255,237,0.09),inset_0_0_22px_rgba(77,255,237,0.035)]">
      {children}
    </section>
  );
}

function BackToPracticeLink() {
  return (
    <a
      className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full border border-[rgba(77,255,237,0.32)] px-5 text-sm text-[rgba(192,240,236,0.9)] shadow-[0_0_18px_rgba(77,255,237,0.12)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.5)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.68)]"
      href="/"
    >
      回到练习
    </a>
  );
}

function StarRow({ rating }: { rating: number }) {
  const safeRating = Math.min(Math.max(Math.round(rating), 1), 5);
  const stars = Array.from({ length: 5 }, (_, index) => index < safeRating);

  return (
    <div
      aria-label={`今天这段 ${safeRating} 星`}
      className="mt-4 flex items-center gap-1.5 text-xl leading-none"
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
          key={`report-list-star-${index}`}
        >
          ★
        </span>
      ))}
    </div>
  );
}

function getReportStatusText(status: LearningReportListStatus) {
  switch (status) {
    case "ready":
      return "已整理";
    case "failed":
      return "整理失败";
    case "skipped":
      return "内容太少";
    case "pending":
    case "running":
      return "正在整理";
  }
}

function formatReportTime(updatedAt: number) {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    return "最近练习";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    month: "numeric",
  }).format(new Date(updatedAt));
}
