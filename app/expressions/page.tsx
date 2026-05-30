"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { SavedExpressionsView } from "@/components/SavedExpressionsView";
import type { SavedExpressionListItem } from "@/lib/saved-expressions";
import {
  ReportAccessChecking,
  UnauthenticatedExpressionAccessGate,
} from "@/components/UnauthenticatedReportAccessGate";

type ExpressionsApiPayload = {
  ok?: boolean;
  expressions?: SavedExpressionListItem[];
  error?: string;
};

export default function ExpressionsPage() {
  const { status: authStatus } = useSession();
  const [expressions, setExpressions] = useState<SavedExpressionListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [requiresSignIn, setRequiresSignIn] = useState(false);

  useEffect(() => {
    if (authStatus !== "authenticated") {
      return;
    }

    let cancelled = false;

    async function loadExpressions() {
      try {
        const response = await fetch("/api/expressions");
        const payload = (await response.json().catch(() => null)) as
          | ExpressionsApiPayload
          | null;

        if (response.status === 401) {
          if (!cancelled) {
            setRequiresSignIn(true);
          }
          return;
        }

        if (!response.ok || !Array.isArray(payload?.expressions)) {
          throw new Error(payload?.error ?? "暂时无法读取我的表达。");
        }

        if (!cancelled) {
          setExpressions(payload.expressions);
          setErrorText(null);
          setRequiresSignIn(false);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorText(
            error instanceof Error ? error.message : "暂时无法读取我的表达。",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadExpressions();

    return () => {
      cancelled = true;
    };
  }, [authStatus]);

  const handleDeleteExpression = async (expressionId: string) => {
    const response = await fetch(
      `/api/expressions/${encodeURIComponent(expressionId)}`,
      { method: "DELETE" },
    );
    const payload = (await response.json().catch(() => null)) as
      | { deleted?: boolean; error?: string }
      | null;

    if (!response.ok || !payload?.deleted) {
      throw new Error(payload?.error ?? "刚才没删掉，稍后再试。");
    }

    setExpressions((current) =>
      current.filter((expression) => expression.id !== expressionId),
    );
  };

  if (authStatus === "loading") {
    return <ReportAccessChecking />;
  }

  if (authStatus === "unauthenticated" || requiresSignIn) {
    return <UnauthenticatedExpressionAccessGate />;
  }

  return (
    <SavedExpressionsView
      errorText={errorText}
      expressions={expressions}
      isLoading={isLoading}
      onDeleteExpression={handleDeleteExpression}
    />
  );
}
