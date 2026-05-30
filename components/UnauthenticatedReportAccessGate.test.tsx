import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigationMocks = vi.hoisted(() => ({
  replace: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/reports/conversation-1",
  useRouter: () => ({ replace: navigationMocks.replace }),
  useSearchParams: () => new URLSearchParams("from=menu"),
}));

vi.mock("next-auth/react", () => ({
  signIn: navigationMocks.signIn,
}));

import {
  buildReportLoginCallbackUrl,
  getNextReportAccessCountdownState,
  getReportAccessCountdownText,
  ReportAccessChecking,
  startReportAccessSignIn,
  UnauthenticatedExpressionAccessGate,
  UnauthenticatedReportAccessGate,
} from "./UnauthenticatedReportAccessGate";

describe("UnauthenticatedReportAccessGate", () => {
  beforeEach(() => {
    navigationMocks.replace.mockClear();
    navigationMocks.signIn.mockClear();
  });

  it("renders a lightweight sign-in gate without report shell copy", () => {
    const html = renderToStaticMarkup(
      createElement(UnauthenticatedReportAccessGate),
    );

    expect(html).toContain("登录后才能查看学习报告");
    expect(html).toContain("学习报告会跟随你的账号保存");
    expect(html).toContain("10 秒后回到首页");
    expect(html).toContain("回到首页");
    expect(html).toContain("登录");
    expect(html).not.toContain("学习报告导航");
    expect(html).not.toContain("暂时无法读取学习报告");
    expect(html).not.toMatch(/401|unauthorized|owner|database|memory/);
  });

  it("renders a lightweight expression sign-in gate", () => {
    const html = renderToStaticMarkup(
      createElement(UnauthenticatedExpressionAccessGate),
    );

    expect(html).toContain("登录后才能保存表达");
    expect(html).toContain("请先回到首页登录。");
    expect(html).toContain("10 秒后回到首页");
    expect(html).toContain("回到首页");
    expect(html).toContain("登录");
    expect(html).not.toContain("学习报告会跟随你的账号保存");
    expect(html).not.toContain("学习报告导航");
  });

  it("builds a report callback URL with search params", () => {
    expect(
      buildReportLoginCallbackUrl(
        "/reports/conversation-1",
        new URLSearchParams("from=menu"),
      ),
    ).toBe("/reports/conversation-1?from=menu");
  });

  it("formats the countdown text", () => {
    expect(getReportAccessCountdownText(10)).toBe("10 秒后回到首页");
    expect(getReportAccessCountdownText(-1)).toBe("0 秒后回到首页");
  });

  it("reports when the countdown should redirect home", () => {
    expect(getNextReportAccessCountdownState(10)).toEqual({
      remainingSeconds: 9,
      shouldRedirect: false,
    });
    expect(getNextReportAccessCountdownState(1)).toEqual({
      remainingSeconds: 0,
      shouldRedirect: true,
    });
  });

  it("starts Google sign-in with the original report callback URL", () => {
    const onStart = vi.fn();

    void startReportAccessSignIn("/reports/conversation-1?from=menu", onStart);

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(navigationMocks.signIn).toHaveBeenCalledWith("google", {
      callbackUrl: "/reports/conversation-1?from=menu",
    });
  });

  it("renders a quiet account checking state", () => {
    const html = renderToStaticMarkup(createElement(ReportAccessChecking));

    expect(html).toContain("正在检查账号");
    expect(html).not.toContain("学习报告导航");
  });
});
