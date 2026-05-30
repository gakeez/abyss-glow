import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  AccountBar,
  AccountMenuLearningReportLink,
  AccountMenuSavedExpressionsLink,
} from "./AccountBar";

describe("AccountBar", () => {
  it("renders the learning report menu link", () => {
    const html = renderToStaticMarkup(
      createElement(AccountMenuLearningReportLink),
    );

    expect(html).toContain("学习报告");
    expect(html).toContain("查看最近几次练习复盘");
    expect(html).toContain('href="/reports"');
  });

  it("renders the saved expressions menu link", () => {
    const html = renderToStaticMarkup(
      createElement(AccountMenuSavedExpressionsLink),
    );

    expect(html).toContain("我的表达");
    expect(html).toContain("保存想下次再用的说法");
    expect(html).toContain('href="/expressions"');
  });

  it("does not expose reports while signed out", () => {
    const html = renderToStaticMarkup(
      createElement(AccountBar, {
        authStatus: "unauthenticated",
        isSignedIn: false,
        onSignIn: vi.fn(),
        onSignOut: vi.fn(),
        quotaLabel: "30 分钟会话",
        trialConsumed: false,
        trialRemainingMs: 60_000,
        userEmail: null,
        userImage: null,
        userName: null,
      }),
    );

    expect(html).toContain("登录");
    expect(html).toContain("登录后开始");
    expect(html).not.toContain("可以开始说话");
    expect(html).not.toContain("学习报告");
    expect(html).not.toContain("/reports");
    expect(html).not.toContain("我的表达");
    expect(html).not.toContain("/expressions");
  });

  it("keeps account menu labels in Chinese", () => {
    const html = renderToStaticMarkup(
      createElement(AccountBar, {
        authStatus: "authenticated",
        isSignedIn: true,
        onSignIn: vi.fn(),
        onSignOut: vi.fn(),
        quotaLabel: "30 分钟会话",
        trialConsumed: false,
        trialRemainingMs: 60_000,
        userEmail: "jia@example.com",
        userImage: null,
        userName: "jiajian ho",
      }),
    );

    expect(html).toContain("记忆开启");
    expect(html).toContain("打开账号菜单");
    expect(html).not.toMatch(/sign in|sign out|memory on|memory off/);
    expect(html).not.toContain("account and memory");
    expect(html).not.toContain("Open account menu");
  });
});
