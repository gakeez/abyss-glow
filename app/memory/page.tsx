"use client";

import {
  Activity,
  BookOpen,
  Building2,
  ChevronDown,
  Clapperboard,
  Coffee,
  Lock,
  MessageCircle,
  Plane,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";

type MemoryFact = {
  key: string;
  label: string;
  value: string;
  updatedAt: number;
};

type SoftMemory = {
  id: string;
  memoryType: "profile" | "interest" | "episode" | "learning";
  summary: string;
  valueText: string | null;
  sourceCount: number;
  lastSeenAt: number;
  expiresAt: number | null;
};

type PracticeStyle = {
  correctionMode: "gentle" | "normal" | "direct";
  replyLength: "short" | "normal";
};

type MemoryOverview = {
  memoryEnabled: boolean;
  facts: MemoryFact[];
  softMemories: SoftMemory[];
  practiceStyle: PracticeStyle;
};

type ForgettableMemoryItem = {
  id: string;
  kind: "fact" | "soft";
  label: string;
  value: string;
  factKey?: string;
};

type IconKey =
  | "activity"
  | "city"
  | "drink"
  | "food"
  | "learning"
  | "movie"
  | "topic"
  | "travel"
  | "default";

type AboutFactValue = ForgettableMemoryItem & {
  searchText: string;
  updatedAt: number;
};

type AboutMemoryCard = {
  iconKey: IconKey;
  id: string;
  kind: "fact" | "soft";
  label: string;
  searchText: string;
  value?: string;
  values?: AboutFactValue[];
};

type TopicChip = {
  iconKey: IconKey;
  id: string;
  label: string;
  searchText: string;
};

const ABOUT_VISIBLE_LIMIT_DESKTOP = 10;
const ABOUT_VISIBLE_LIMIT_MOBILE = 6;
const TOPIC_VISIBLE_LIMIT = 12;

const DEFAULT_PRACTICE_STYLE: PracticeStyle = {
  correctionMode: "normal",
  replyLength: "normal",
};

const CORRECTION_OPTIONS: Array<{
  value: PracticeStyle["correctionMode"];
  label: string;
}> = [
  { value: "gentle", label: "温和" },
  { value: "normal", label: "适中" },
  { value: "direct", label: "直接" },
];

const REPLY_LENGTH_OPTIONS: Array<{
  value: PracticeStyle["replyLength"];
  label: string;
}> = [
  { value: "short", label: "短一点" },
  { value: "normal", label: "正常" },
];

const ICON_COMPONENTS: Record<IconKey, LucideIcon> = {
  activity: Activity,
  city: Building2,
  default: Sparkles,
  drink: Coffee,
  food: Utensils,
  learning: BookOpen,
  movie: Clapperboard,
  topic: MessageCircle,
  travel: Plane,
};

const PARTICLES = [
  { id: "memory-snow-1", left: "14%", size: 2, duration: "38s", delay: "0s" },
  { id: "memory-snow-2", left: "31%", size: 3, duration: "52s", delay: "8s" },
  { id: "memory-snow-3", left: "49%", size: 2, duration: "44s", delay: "18s" },
  { id: "memory-snow-4", left: "68%", size: 4, duration: "58s", delay: "5s" },
  { id: "memory-snow-5", left: "86%", size: 2.5, duration: "46s", delay: "13s" },
];

export default function MemoryPage() {
  const { status } = useSession();
  const isSignedIn = status === "authenticated";
  const [overview, setOverview] = useState<MemoryOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const [expandedAbout, setExpandedAbout] = useState(false);
  const [expandedTopics, setExpandedTopics] = useState(false);
  const [isMemoryUpdating, setIsMemoryUpdating] = useState(false);
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);
  const [isPracticeUpdating, setIsPracticeUpdating] = useState(false);
  const [pendingForgetItem, setPendingForgetItem] =
    useState<ForgettableMemoryItem | null>(null);
  const [expandedValueGroupIds, setExpandedValueGroupIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const loadOverview = useCallback(async () => {
    if (!isSignedIn) {
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const response = await fetch("/api/memory/overview");
      const payload = (await response.json().catch(() => null)) as
        | (Partial<MemoryOverview> & { error?: string })
        | null;

      if (
        !response.ok ||
        typeof payload?.memoryEnabled !== "boolean" ||
        !Array.isArray(payload.facts) ||
        !Array.isArray(payload.softMemories)
      ) {
        throw new Error("暂时无法读取记忆内容");
      }

      setOverview({
        memoryEnabled: payload.memoryEnabled,
        facts: payload.facts,
        softMemories: payload.softMemories,
        practiceStyle: payload.practiceStyle ?? DEFAULT_PRACTICE_STYLE,
      });
    } catch (loadError) {
      setError(getErrorMessage(loadError, "暂时无法读取记忆内容"));
    } finally {
      setIsLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (status === "loading") {
      return;
    }

    if (!isSignedIn) {
      setOverview(null);
      setError("");
      return;
    }

    void loadOverview();
  }, [isSignedIn, loadOverview, status]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const syncViewport = () => setIsNarrowViewport(media.matches);

    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);

  const aboutCards = useMemo<AboutMemoryCard[]>(() => {
    if (!overview) {
      return [];
    }

    return buildAboutCards(overview);
  }, [overview]);

  const topicChips = useMemo<TopicChip[]>(() => {
    if (!overview) {
      return [];
    }

    return buildTopicChips(overview);
  }, [overview]);

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const filteredAboutCards = useMemo(
    () => filterAboutCardsBySearch(aboutCards, normalizedSearchQuery),
    [aboutCards, normalizedSearchQuery],
  );
  const filteredTopicChips = useMemo(
    () => filterBySearch(topicChips, normalizedSearchQuery),
    [topicChips, normalizedSearchQuery],
  );

  const aboutVisibleLimit = isNarrowViewport
    ? ABOUT_VISIBLE_LIMIT_MOBILE
    : ABOUT_VISIBLE_LIMIT_DESKTOP;
  const visibleAboutCards = expandedAbout
    ? filteredAboutCards
    : filteredAboutCards.slice(0, aboutVisibleLimit);
  const visibleTopicChips = expandedTopics
    ? filteredTopicChips
    : filteredTopicChips.slice(0, TOPIC_VISIBLE_LIMIT);
  const shouldCollapseAbout = filteredAboutCards.length > aboutVisibleLimit;
  const shouldCollapseTopics = filteredTopicChips.length > TOPIC_VISIBLE_LIMIT;
  const hasSearchQuery = normalizedSearchQuery.length > 0;
  const aboutItemCount = countAboutItems(filteredAboutCards);

  const handleMemoryToggle = useCallback(async () => {
    if (!overview || isMemoryUpdating) {
      return;
    }

    const previous = overview;
    const nextMemoryEnabled = !overview.memoryEnabled;
    setOverview({ ...overview, memoryEnabled: nextMemoryEnabled });
    setIsMemoryUpdating(true);
    setError("");

    try {
      const response = await fetch("/api/memory/settings", {
        body: JSON.stringify({ memoryEnabled: nextMemoryEnabled }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
      });
      const payload = (await response.json().catch(() => null)) as
        | { memoryEnabled?: boolean; error?: string }
        | null;

      if (!response.ok || typeof payload?.memoryEnabled !== "boolean") {
        throw new Error("记忆开关更新失败");
      }

      const memoryEnabled = payload.memoryEnabled;
      setOverview((current) =>
        current ? { ...current, memoryEnabled } : current,
      );
    } catch (updateError) {
      setOverview(previous);
      setError(getErrorMessage(updateError, "记忆开关更新失败"));
    } finally {
      setIsMemoryUpdating(false);
    }
  }, [isMemoryUpdating, overview]);

  const handlePracticeStyleChange = useCallback(
    async (nextPracticeStyle: PracticeStyle) => {
      if (!overview || isPracticeUpdating) {
        return;
      }

      const previous = overview;
      setOverview({ ...overview, practiceStyle: nextPracticeStyle });
      setIsPracticeUpdating(true);
      setError("");

      try {
        const response = await fetch("/api/memory/practice-style", {
          body: JSON.stringify(nextPracticeStyle),
          headers: { "Content-Type": "application/json" },
          method: "PATCH",
        });
        const payload = (await response.json().catch(() => null)) as
          | { practiceStyle?: PracticeStyle; error?: string }
          | null;

        if (!response.ok || !payload?.practiceStyle) {
          throw new Error("练习偏好更新失败");
        }

        const { practiceStyle } = payload;
        setOverview((current) =>
          current ? { ...current, practiceStyle } : current,
        );
      } catch (updateError) {
        setOverview(previous);
        setError(getErrorMessage(updateError, "练习偏好更新失败"));
      } finally {
        setIsPracticeUpdating(false);
      }
    },
    [isPracticeUpdating, overview],
  );

  const handleForget = useCallback(async (item: ForgettableMemoryItem) => {
    setDeletingIds((current) =>
      current.includes(item.id) ? current : [...current, item.id],
    );
    setError("");

    try {
      const path =
        item.kind === "fact"
          ? `/api/memory/facts/${encodeURIComponent(
              item.factKey ?? item.id,
            )}?value=${encodeURIComponent(item.value)}`
          : `/api/memory/soft-memories/${encodeURIComponent(item.id)}`;
      const response = await fetch(path, { method: "DELETE" });
      const payload = (await response.json().catch(() => null)) as
        | { deleted?: boolean; error?: string }
        | null;

      if (!response.ok || !payload?.deleted) {
        throw new Error("暂时无法忘记这条内容");
      }

      setOverview((current) => {
        if (!current) {
          return current;
        }

        return item.kind === "fact"
          ? {
              ...current,
              facts: current.facts.filter(
                (fact) =>
                  fact.key !== (item.factKey ?? item.id) ||
                  fact.value !== item.value,
              ),
            }
          : {
              ...current,
              softMemories: current.softMemories.filter(
                (memory) => memory.id !== item.id,
              ),
            };
      });
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, "暂时无法忘记这条内容"));
    } finally {
      setDeletingIds((current) => current.filter((id) => id !== item.id));
    }
  }, []);

  const handleConfirmForget = useCallback(async () => {
    if (!pendingForgetItem) {
      return;
    }

    await handleForget(pendingForgetItem);
    setPendingForgetItem(null);
  }, [handleForget, pendingForgetItem]);

  const isConfirmingForget = pendingForgetItem
    ? deletingIds.includes(pendingForgetItem.id)
    : false;

  return (
    <main className="fixed inset-0 overflow-y-auto bg-abyss px-4 py-4 text-text-agent transcript-scroll sm:px-6">
      <MemorySnow />
      <div className="relative z-10 mx-auto flex min-h-full w-full max-w-[680px] flex-col gap-4 pb-7">
        <header
          aria-label="记忆页顶部栏"
          className="flex items-center justify-between gap-3"
        >
          <p className="glow-agent shrink-0 text-[1.05rem] font-medium tracking-normal">
            abyss glow
          </p>
          <Link
            className="min-h-11 rounded-full border border-[rgba(192,240,236,0.12)] px-4 py-2 text-sm text-[rgba(232,228,239,0.52)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.34)] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.58)]"
            href="/"
          >
            回到练习
          </Link>
        </header>

        <section className="pt-2 text-center">
          <p className="glow-agent text-[1.7rem] font-medium tracking-normal sm:text-[1.9rem]">
            我记得的内容
          </p>
          <p className="mx-auto mt-1 max-w-[360px] text-sm leading-6 text-[rgba(232,228,239,0.48)]">
            这些内容只用来帮你下次练得更贴近真实场景。
          </p>
        </section>

        {status === "loading" || isLoading ? (
          <QuietPanel>
            <p className="glow-agent text-center text-sm">正在读取记忆</p>
          </QuietPanel>
        ) : !isSignedIn ? (
          <QuietPanel className="mx-auto w-full max-w-[560px]">
            <div className="flex flex-col items-center gap-4 text-center">
              <p className="text-sm leading-6 text-[rgba(232,228,239,0.64)]">
                登录后可以查看我记得的内容。
              </p>
              <button
                className="min-h-11 rounded-full border border-[rgba(77,255,237,0.54)] bg-[rgba(77,255,237,0.04)] px-5 text-sm text-[rgba(192,240,236,0.92)] shadow-[0_0_18px_rgba(77,255,237,0.14)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.76)] focus-visible:outline-none focus-visible:border-[rgba(192,240,236,0.96)]"
                onClick={() => void signIn("google", { callbackUrl: "/memory" })}
                type="button"
              >
                登录
              </button>
            </div>
          </QuietPanel>
        ) : overview ? (
          <>
            <div className="grid gap-2">
              <MemoryToggleControl
                disabled={isMemoryUpdating}
                isEnabled={overview.memoryEnabled}
                onToggle={handleMemoryToggle}
              />
              <SearchControl
                onChange={setSearchQuery}
                value={searchQuery}
              />
            </div>

            <MemoryListPanel
              count={aboutItemCount}
              emptyText={hasSearchQuery ? "没有匹配的记忆" : "还没有稳定记忆"}
              title="关于你"
              subtitle="稳定事实，例如称呼、目标语言和常用场景。"
            >
              {visibleAboutCards.length ? (
                <div className="grid gap-2">
                  {visibleAboutCards.map((card) => (
                    <AboutCard
                      card={card}
                      deletingIds={deletingIds}
                      expandedValueGroupIds={expandedValueGroupIds}
                      key={`${card.kind}-${card.id}`}
                      onToggleValueGroup={(groupId) =>
                        setExpandedValueGroupIds((current) =>
                          current.includes(groupId)
                            ? current.filter((id) => id !== groupId)
                            : [...current, groupId],
                        )
                      }
                      onRequestForget={setPendingForgetItem}
                    />
                  ))}
                </div>
              ) : null}
              {shouldCollapseAbout ? (
                <ShowMoreButton
                  count={filteredAboutCards.length - visibleAboutCards.length}
                  isExpanded={expandedAbout}
                  onClick={() => setExpandedAbout((current) => !current)}
                />
              ) : null}
            </MemoryListPanel>

            <MemoryListPanel
              count={filteredTopicChips.length}
              emptyText={hasSearchQuery ? "没有匹配的记忆" : "还没有常聊的话题"}
              title="常聊的话题"
              subtitle="我会用这些话题让练习更贴近你。"
            >
              {visibleTopicChips.length ? (
                <div className="flex flex-wrap gap-2">
                  {visibleTopicChips.map((topic) => (
                    <TopicPill key={topic.id} topic={topic} />
                  ))}
                </div>
              ) : null}
              {shouldCollapseTopics ? (
                <ShowMoreButton
                  count={filteredTopicChips.length - visibleTopicChips.length}
                  isExpanded={expandedTopics}
                  onClick={() => setExpandedTopics((current) => !current)}
                />
              ) : null}
            </MemoryListPanel>

            <QuietPanel>
              <SectionHeading
                subtitle="控制我纠正得多直接、回复多长。"
                title="练习偏好"
              />
              <div className="space-y-2">
                <PracticeControlRow
                  description="我纠正得多直接"
                  disabled={isPracticeUpdating}
                  icon={Sparkles}
                  label="纠正方式"
                  options={CORRECTION_OPTIONS}
                  value={overview.practiceStyle.correctionMode}
                  onChange={(correctionMode) =>
                    void handlePracticeStyleChange({
                      ...overview.practiceStyle,
                      correctionMode,
                    })
                  }
                />
                <PracticeControlRow
                  description="我每次回复的长度"
                  disabled={isPracticeUpdating}
                  icon={MessageCircle}
                  label="回复长度"
                  options={REPLY_LENGTH_OPTIONS}
                  value={overview.practiceStyle.replyLength}
                  onChange={(replyLength) =>
                    void handlePracticeStyleChange({
                      ...overview.practiceStyle,
                      replyLength,
                    })
                  }
                />
              </div>
            </QuietPanel>

            <p className="flex items-center justify-center gap-2 pb-2 pt-1 text-xs text-[rgba(232,228,239,0.42)]">
              <Lock aria-hidden="true" className="h-3.5 w-3.5" />
              这些内容只用于帮你练得更贴近真实场景
            </p>
          </>
        ) : (
          <QuietPanel className="mx-auto w-full max-w-[560px]">
            <p className="text-center text-sm text-[rgba(232,228,239,0.58)]">
              暂时无法读取记忆内容
            </p>
          </QuietPanel>
        )}

        {error ? (
          <p className="px-2 text-center text-xs leading-5 text-[rgba(255,138,128,0.78)]">
            {error}
          </p>
        ) : null}
      </div>
      {pendingForgetItem ? (
        <ForgetConfirmDialog
          item={pendingForgetItem}
          isForgetting={isConfirmingForget}
          onCancel={() => setPendingForgetItem(null)}
          onConfirm={() => void handleConfirmForget()}
        />
      ) : null}
    </main>
  );
}

function MemoryToggleControl({
  disabled,
  isEnabled,
  onToggle,
}: {
  disabled: boolean;
  isEnabled: boolean;
  onToggle: () => void;
}) {
  return (
    <QuietPanel className="flex min-h-[54px] items-center justify-between gap-3 px-3 py-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <p className="text-base text-[rgba(232,228,239,0.88)]">记忆开关</p>
        <p className="text-sm text-[rgba(232,228,239,0.46)]">
          {isEnabled ? "开启" : "关闭"}
        </p>
      </div>
      <button
        aria-checked={isEnabled}
        className="relative h-11 w-[74px] shrink-0 rounded-full border border-[rgba(77,255,237,0.38)] bg-[rgba(77,255,237,0.04)] p-1 shadow-[inset_0_0_16px_rgba(77,255,237,0.04)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.58)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.72)] disabled:cursor-not-allowed disabled:opacity-50"
        disabled={disabled}
        onClick={onToggle}
        role="switch"
        type="button"
      >
        <span
          aria-hidden="true"
          className={`absolute top-1/2 h-8 w-8 -translate-y-1/2 rounded-full border border-[rgba(192,240,236,0.24)] transition-all duration-300 ease-[ease] ${
            isEnabled
              ? "left-[38px] bg-[rgba(77,255,237,0.68)] shadow-[0_0_18px_rgba(77,255,237,0.42)]"
              : "left-1 bg-[rgba(232,228,239,0.12)] shadow-[0_0_10px_rgba(232,228,239,0.08)]"
          }`}
        />
        <span className="sr-only">
          {isEnabled ? "关闭记忆" : "开启记忆"}
        </span>
      </button>
    </QuietPanel>
  );
}

function SearchControl({
  onChange,
  value,
}: {
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <div className="flex min-h-[54px] items-center gap-2.5 rounded-xl border border-[rgba(192,240,236,0.12)] bg-[rgba(3,13,28,0.68)] px-3 shadow-[0_0_28px_rgba(77,255,237,0.08),inset_0_0_22px_rgba(77,255,237,0.025)] backdrop-blur-[18px] transition-all duration-300 ease-[ease] focus-within:border-[rgba(77,255,237,0.42)]">
      <Search
        aria-hidden="true"
        className="h-5 w-5 shrink-0 text-[rgba(232,228,239,0.58)]"
      />
      <label className="sr-only" htmlFor="memory-search">
        搜索记忆
      </label>
      <input
        id="memory-search"
        className="min-w-0 flex-1 bg-transparent text-sm text-[rgba(232,228,239,0.82)] outline-none placeholder:text-[rgba(232,228,239,0.38)]"
        onChange={(event) => onChange(event.target.value)}
        placeholder="搜索记忆"
        type="search"
        value={value}
      />
      {value ? (
        <button
          className="grid min-h-11 w-11 shrink-0 place-items-center rounded-full text-[rgba(232,228,239,0.48)] transition-all duration-300 ease-[ease] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:text-[rgba(192,240,236,0.9)]"
          onClick={() => onChange("")}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
          <span className="sr-only">清空搜索</span>
        </button>
      ) : null}
    </div>
  );
}

function MemoryListPanel({
  children,
  count,
  emptyText,
  subtitle,
  title,
}: {
  children: ReactNode;
  count: number;
  emptyText: string;
  subtitle: string;
  title: string;
}) {
  return (
    <QuietPanel>
      <SectionHeading count={count} subtitle={subtitle} title={title} />
      {count ? (
        children
      ) : (
        <p className="rounded-lg border border-[rgba(192,240,236,0.08)] bg-[rgba(255,255,255,0.018)] px-3 py-3 text-sm text-[rgba(232,228,239,0.46)]">
          {emptyText}
        </p>
      )}
    </QuietPanel>
  );
}

function SectionHeading({
  count,
  subtitle,
  title,
}: {
  count?: number;
  subtitle: string;
  title: string;
}) {
  return (
    <div className="mb-2.5">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-medium tracking-normal text-[rgba(232,228,239,0.92)] sm:text-lg">
          {title}
        </h2>
        {typeof count === "number" ? (
          <span className="rounded-full bg-[rgba(232,228,239,0.09)] px-2 py-1 text-xs text-[rgba(232,228,239,0.7)]">
            {count}
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 text-xs text-[rgba(232,228,239,0.48)] sm:text-sm">
        {subtitle}
      </p>
    </div>
  );
}

function AboutCard({
  card,
  deletingIds,
  expandedValueGroupIds,
  onToggleValueGroup,
  onRequestForget,
}: {
  card: AboutMemoryCard;
  deletingIds: string[];
  expandedValueGroupIds: string[];
  onToggleValueGroup: (groupId: string) => void;
  onRequestForget: (item: ForgettableMemoryItem) => void;
}) {
  const Icon = ICON_COMPONENTS[card.iconKey];
  const factValues = card.values ?? [];
  const isValueGroup = card.kind === "fact" && factValues.length > 0;
  const isExpanded = expandedValueGroupIds.includes(card.id);
  const visibleFactValues =
    isValueGroup && !isExpanded ? factValues.slice(0, 4) : factValues;
  const hiddenFactValueCount = factValues.length - visibleFactValues.length;
  const isSoftDeleting = deletingIds.includes(card.id);

  return (
    <div className="flex min-h-[58px] gap-2.5 rounded-lg border border-[rgba(192,240,236,0.1)] bg-[rgba(255,255,255,0.026)] px-2.5 py-1.5 shadow-[inset_0_0_18px_rgba(177,156,217,0.025)]">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[rgba(192,240,236,0.06)] text-[rgba(192,240,236,0.9)] shadow-[0_0_12px_rgba(77,255,237,0.08)]">
        <Icon aria-hidden="true" className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-[rgba(232,228,239,0.46)]">
          {card.label}
        </p>
        {isValueGroup ? (
          <div className="mt-1 space-y-1">
            {visibleFactValues.map((factValue) => {
              const isDeleting = deletingIds.includes(factValue.id);

              return (
                <div
                  className="flex min-w-0 items-center gap-2"
                  key={factValue.id}
                >
                  <p className="min-w-0 flex-1 truncate text-sm leading-5 text-[rgba(232,228,239,0.9)] sm:text-base sm:leading-6">
                    {factValue.value}
                  </p>
                  <button
                    className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[rgba(192,240,236,0.1)] px-2.5 text-xs text-[rgba(232,228,239,0.5)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.28)] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.5)] disabled:cursor-not-allowed disabled:opacity-45"
                    disabled={isDeleting}
                    onClick={() => onRequestForget(factValue)}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    {isDeleting ? "正在忘记" : "忘记"}
                  </button>
                </div>
              );
            })}
            {hiddenFactValueCount > 0 || factValues.length > 4 ? (
              <button
                className="min-h-11 rounded-full text-xs text-[rgba(232,228,239,0.48)] transition-all duration-300 ease-[ease] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:text-[rgba(192,240,236,0.92)]"
                onClick={() => onToggleValueGroup(card.id)}
                type="button"
              >
                {isExpanded ? "收起" : `展开 ${hiddenFactValueCount} 条`}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="truncate text-sm leading-5 text-[rgba(232,228,239,0.9)] sm:text-base sm:leading-6">
            {card.value}
          </p>
        )}
      </div>
      {!isValueGroup ? (
        <button
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[rgba(192,240,236,0.1)] px-3 text-xs text-[rgba(232,228,239,0.5)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.28)] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.5)] disabled:cursor-not-allowed disabled:opacity-45"
          disabled={isSoftDeleting}
          onClick={() =>
            onRequestForget({
              id: card.id,
              kind: card.kind,
              label: card.label,
              value: card.value ?? "",
            })
          }
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          {isSoftDeleting ? "正在忘记" : "忘记"}
        </button>
      ) : null}
    </div>
  );
}

function ForgetConfirmDialog({
  isForgetting,
  item,
  onCancel,
  onConfirm,
}: {
  isForgetting: boolean;
  item: ForgettableMemoryItem;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(2,8,20,0.72)] px-4 backdrop-blur-[10px]">
      <div
        aria-modal="true"
        className="w-full max-w-[360px] rounded-xl border border-[rgba(192,240,236,0.16)] bg-[rgba(3,13,28,0.94)] p-4 shadow-[0_0_34px_rgba(77,255,237,0.12),inset_0_0_22px_rgba(77,255,237,0.03)]"
        role="dialog"
      >
        <p className="text-base text-[rgba(232,228,239,0.9)]">
          确认忘记这条内容？
        </p>
        <p className="mt-2 text-sm leading-6 text-[rgba(232,228,239,0.52)]">
          {item.label}: {item.value}
        </p>
        <p className="mt-2 text-xs leading-5 text-[rgba(232,228,239,0.4)]">
          我以后不会再用它来调整练习。
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            className="min-h-11 rounded-full border border-[rgba(192,240,236,0.12)] px-4 text-sm text-[rgba(232,228,239,0.62)] transition-all duration-300 ease-[ease] hover:border-[rgba(77,255,237,0.28)] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:border-[rgba(77,255,237,0.5)] disabled:cursor-not-allowed disabled:opacity-45"
            disabled={isForgetting}
            onClick={onCancel}
            type="button"
          >
            取消
          </button>
          <button
            className="min-h-11 rounded-full border border-[rgba(255,138,128,0.34)] bg-[rgba(255,138,128,0.04)] px-4 text-sm text-[rgba(255,138,128,0.82)] transition-all duration-300 ease-[ease] hover:border-[rgba(255,138,128,0.54)] hover:text-[rgba(255,184,178,0.92)] focus-visible:outline-none focus-visible:border-[rgba(255,138,128,0.7)] disabled:cursor-not-allowed disabled:opacity-45"
            disabled={isForgetting}
            onClick={onConfirm}
            type="button"
          >
            {isForgetting ? "正在忘记" : "确认忘记"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TopicPill({ topic }: { topic: TopicChip }) {
  const Icon = ICON_COMPONENTS[topic.iconKey];

  return (
    <span className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-[rgba(192,240,236,0.13)] bg-[rgba(255,255,255,0.024)] px-3 text-sm text-[rgba(232,228,239,0.82)] shadow-[inset_0_0_14px_rgba(177,156,217,0.02)]">
      <Icon
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-[rgba(192,240,236,0.88)]"
      />
      <span className="truncate">{topic.label}</span>
    </span>
  );
}

function ShowMoreButton({
  count,
  isExpanded,
  onClick,
}: {
  count: number;
  isExpanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="mx-auto mt-2 flex min-h-11 items-center gap-2 rounded-full px-4 text-sm text-[rgba(232,228,239,0.48)] transition-all duration-300 ease-[ease] hover:text-[rgba(192,240,236,0.82)] focus-visible:outline-none focus-visible:text-[rgba(192,240,236,0.92)]"
      onClick={onClick}
      type="button"
    >
      {isExpanded ? "收起" : `展开 ${count} 条`}
      <ChevronDown
        aria-hidden="true"
        className={`h-4 w-4 transition-transform duration-300 ease-[ease] ${
          isExpanded ? "rotate-180" : ""
        }`}
      />
    </button>
  );
}

function PracticeControlRow<TValue extends string>({
  description,
  disabled,
  icon: Icon,
  label,
  onChange,
  options,
  value,
}: {
  description: string;
  disabled: boolean;
  icon: LucideIcon;
  label: string;
  onChange: (value: TValue) => void;
  options: Array<{ value: TValue; label: string }>;
  value: TValue;
}) {
  return (
    <div className="grid gap-2 rounded-lg border border-[rgba(192,240,236,0.1)] bg-[rgba(255,255,255,0.022)] p-2 shadow-[inset_0_0_18px_rgba(177,156,217,0.018)]">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[rgba(192,240,236,0.86)]">
          <Icon aria-hidden="true" className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm text-[rgba(232,228,239,0.86)]">
            {label}
          </p>
          <p className="truncate text-xs text-[rgba(232,228,239,0.46)]">
            {description}
          </p>
        </div>
      </div>
      <div
        className="grid gap-1 rounded-full border border-[rgba(192,240,236,0.09)] bg-[rgba(2,8,20,0.48)] p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const isSelected = option.value === value;

          return (
            <button
              className={`min-h-11 rounded-full px-3 text-sm transition-all duration-300 ease-[ease] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                isSelected
                  ? "border border-[rgba(77,255,237,0.5)] bg-[rgba(77,255,237,0.12)] text-[rgba(192,240,236,0.96)] shadow-[0_0_18px_rgba(77,255,237,0.16)]"
                  : "border border-transparent text-[rgba(232,228,239,0.52)] hover:text-[rgba(192,240,236,0.82)]"
              }`}
              disabled={disabled}
              key={option.value}
              onClick={() => onChange(option.value)}
              type="button"
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function QuietPanel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-[rgba(192,240,236,0.12)] bg-[rgba(3,13,28,0.68)] p-3 shadow-[0_0_28px_rgba(77,255,237,0.08),inset_0_0_22px_rgba(77,255,237,0.025)] backdrop-blur-[18px] sm:p-4 ${className}`}
    >
      {children}
    </section>
  );
}

function MemorySnow() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {PARTICLES.map((particle) => (
        <span
          className="absolute top-0 rounded-full bg-marine-snow opacity-0 shadow-[0_0_6px_rgba(255,228,160,0.5)] animate-marine-drift"
          key={particle.id}
          style={{
            animationDelay: particle.delay,
            animationDuration: particle.duration,
            height: `${particle.size}px`,
            left: particle.left,
            width: `${particle.size}px`,
          }}
        />
      ))}
    </div>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function buildAboutCards(overview: MemoryOverview): AboutMemoryCard[] {
  const cards: AboutMemoryCard[] = [];
  const factsByKey = new Map<
    string,
    {
      iconKey: IconKey;
      label: string;
      searchText: string;
      values: AboutFactValue[];
      updatedAt: number;
    }
  >();

  for (const fact of overview.facts) {
    const existing = factsByKey.get(fact.key);
    const value: AboutFactValue = {
      factKey: fact.key,
      id: `fact:${fact.key}:${fact.value.toLowerCase()}`,
      kind: "fact",
      label: fact.label,
      searchText: `${fact.key} ${fact.label} ${fact.value}`,
      updatedAt: fact.updatedAt,
      value: fact.value,
    };

    if (existing) {
      existing.values.push(value);
      existing.searchText = `${existing.searchText} ${fact.value}`;
      existing.updatedAt = Math.max(existing.updatedAt, fact.updatedAt);
      continue;
    }

    factsByKey.set(fact.key, {
      iconKey: pickIconKey(`${fact.key} ${fact.label} ${fact.value}`),
      label: fact.label,
      searchText: `${fact.key} ${fact.label} ${fact.value}`,
      updatedAt: fact.updatedAt,
      values: [value],
    });
  }

  for (const [factKey, factGroup] of factsByKey.entries()) {
    factGroup.values.sort((left, right) => right.updatedAt - left.updatedAt);
    cards.push({
      iconKey: factGroup.iconKey,
      id: factKey,
      kind: "fact",
      label: factGroup.label,
      searchText: factGroup.searchText,
      values: factGroup.values,
    });
  }

  for (const memory of overview.softMemories) {
    if (memory.memoryType !== "profile" && memory.memoryType !== "learning") {
      continue;
    }

    const label = memory.memoryType === "learning" ? "练习重点" : "偏好";
    const searchText = `${label} ${memory.summary} ${memory.valueText ?? ""}`;

    cards.push({
      iconKey:
        memory.memoryType === "learning" ? "learning" : pickIconKey(searchText),
      id: memory.id,
      kind: "soft",
      label,
      searchText,
      value: memory.summary,
    });
  }

  return cards;
}

function buildTopicChips(overview: MemoryOverview): TopicChip[] {
  const topics: TopicChip[] = [];

  for (const memory of overview.softMemories) {
    if (memory.memoryType !== "interest" && memory.memoryType !== "episode") {
      continue;
    }

    const searchText = `${memory.memoryType} ${memory.summary} ${memory.valueText ?? ""}`;

    topics.push({
      iconKey: pickIconKey(searchText),
      id: memory.id,
      label: truncateText(memory.summary, 42),
      searchText,
    });
  }

  return topics;
}

function filterBySearch<TItem extends { searchText: string }>(
  items: TItem[],
  query: string,
) {
  if (!query) {
    return items;
  }

  return items.filter((item) => item.searchText.toLowerCase().includes(query));
}

function filterAboutCardsBySearch(
  cards: AboutMemoryCard[],
  query: string,
) {
  if (!query) {
    return cards;
  }

  const filteredCards: AboutMemoryCard[] = [];

  for (const card of cards) {
    const cardMatches = card.searchText.toLowerCase().includes(query);

    if (!card.values?.length) {
      if (cardMatches) {
        filteredCards.push(card);
      }

      continue;
    }

    const labelMatches = `${card.id} ${card.label}`.toLowerCase().includes(query);
    const values = labelMatches
      ? card.values
      : card.values.filter((value) =>
          value.searchText.toLowerCase().includes(query),
        );

    if (values.length || cardMatches) {
      filteredCards.push({
        ...card,
        searchText: `${card.id} ${card.label} ${values
          .map((value) => value.value)
          .join(" ")}`,
        values: values.length ? values : card.values,
      });
    }
  }

  return filteredCards;
}

function countAboutItems(cards: AboutMemoryCard[]) {
  return cards.reduce(
    (count, card) => count + (card.values?.length ?? 1),
    0,
  );
}

function pickIconKey(text: string): IconKey {
  const normalized = text.toLowerCase();

  if (/\b(drink|tea|coffee|cup|latte)\b/.test(normalized)) {
    return "drink";
  }

  if (/\b(food|hamburger|burger|restaurant|meal|eat|pizza)\b/.test(normalized)) {
    return "food";
  }

  if (/\b(sport|running|run|exercise|workout|fitness)\b/.test(normalized)) {
    return "activity";
  }

  if (/\b(travel|trip|flight|iceland|vacation)\b/.test(normalized)) {
    return "travel";
  }

  if (/\b(city|new york|place|places|home|live|life)\b/.test(normalized)) {
    return "city";
  }

  if (/\b(movie|movies|film|show|shows|series|netflix|severance|watch)\b/.test(normalized)) {
    return "movie";
  }

  if (/\b(learn|learning|goal|practice|english|style)\b/.test(normalized)) {
    return "learning";
  }

  if (/\b(topic|talk|slang|idea|ideas|book|books)\b/.test(normalized)) {
    return "topic";
  }

  return "default";
}

function truncateText(text: string, maxLength: number) {
  const normalized = text.trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trimEnd()}...`;
}
