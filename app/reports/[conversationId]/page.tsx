"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  LearningReportView,
  type LearningReportViewModel,
} from "@/components/LearningReportView";
import {
  ReportAccessChecking,
  UnauthenticatedReportAccessGate,
} from "@/components/UnauthenticatedReportAccessGate";

type LearningReportApiPayload = {
  ok?: boolean;
  learningReport?: LearningReportViewModel;
  error?: string;
};

export default function LearningReportPage() {
  const { status: authStatus } = useSession();
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const [reportState, setReportState] = useState<LearningReportViewModel | null>(
    null,
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [requiresSignIn, setRequiresSignIn] = useState(false);

  useEffect(() => {
    if (authStatus !== "authenticated") {
      return;
    }

    let cancelled = false;

    async function loadReport() {
      try {
        const response = await fetch(
          `/api/conversations/${encodeURIComponent(conversationId)}/learning-report`,
        );
        const payload = (await response.json().catch(() => null)) as
          | LearningReportApiPayload
          | null;

        if (response.status === 401) {
          if (!cancelled) {
            setRequiresSignIn(true);
          }
          return;
        }

        if (!response.ok || !payload?.learningReport) {
          throw new Error(payload?.error ?? "learning report unavailable");
        }

        if (!cancelled) {
          setReportState(payload.learningReport);
          setErrorText(null);
          setRequiresSignIn(false);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorText(
            error instanceof Error ? error.message : "learning report unavailable",
          );
        }
      }
    }

    void loadReport();

    return () => {
      cancelled = true;
    };
  }, [authStatus, conversationId]);

  if (authStatus === "loading") {
    return <ReportAccessChecking />;
  }

  if (authStatus === "unauthenticated" || requiresSignIn) {
    return <UnauthenticatedReportAccessGate />;
  }

  if (errorText) {
    return (
      <LearningReportView
        reportState={{
          conversationId,
          errorText,
          report: null,
          status: "failed",
          trend: {
            averageStars: null,
            direction: "unknown",
            latestStars: null,
            recentReports: [],
            reportCount: 0,
            summary: "暂时无法读取学习报告。",
          },
          updatedAt: null,
        }}
      />
    );
  }

  return (
    <LearningReportView
      reportState={
        reportState ?? {
          conversationId,
          errorText: null,
          report: null,
          status: "running",
          trend: {
            averageStars: null,
            direction: "unknown",
            latestStars: null,
            recentReports: [],
            reportCount: 0,
            summary: "学习报告还在整理。",
          },
          updatedAt: null,
        }
      }
    />
  );
}
