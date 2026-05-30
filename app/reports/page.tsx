"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  LearningReportListView,
  type LearningReportListItem,
} from "@/components/LearningReportListView";
import {
  ReportAccessChecking,
  UnauthenticatedReportAccessGate,
} from "@/components/UnauthenticatedReportAccessGate";

type ReportsApiPayload = {
  ok?: boolean;
  reports?: LearningReportListItem[];
  error?: string;
};

export default function ReportsPage() {
  const { status: authStatus } = useSession();
  const [reports, setReports] = useState<LearningReportListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [requiresSignIn, setRequiresSignIn] = useState(false);

  useEffect(() => {
    if (authStatus !== "authenticated") {
      return;
    }

    let cancelled = false;

    async function loadReports() {
      try {
        const response = await fetch("/api/reports");
        const payload = (await response.json().catch(() => null)) as
          | ReportsApiPayload
          | null;

        if (response.status === 401) {
          if (!cancelled) {
            setRequiresSignIn(true);
          }
          return;
        }

        if (!response.ok || !Array.isArray(payload?.reports)) {
          throw new Error(payload?.error ?? "暂时无法读取学习报告。");
        }

        if (!cancelled) {
          setReports(payload.reports);
          setErrorText(null);
          setRequiresSignIn(false);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorText(
            error instanceof Error
              ? error.message
              : "暂时无法读取学习报告。",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadReports();

    return () => {
      cancelled = true;
    };
  }, [authStatus]);

  if (authStatus === "loading") {
    return <ReportAccessChecking />;
  }

  if (authStatus === "unauthenticated" || requiresSignIn) {
    return <UnauthenticatedReportAccessGate />;
  }

  return (
    <LearningReportListView
      errorText={errorText}
      isLoading={isLoading}
      reports={reports}
    />
  );
}
