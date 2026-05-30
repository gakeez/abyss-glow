"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Message = {
  id: string;
  text: string;
  isUser: boolean;
  isStreaming: boolean;
};

function renderMessageText(text: string) {
  const segments = text.split(/(\[\[.*?\]\])/g);

  return segments.map((segment, index) => {
    const isCorrection = segment.startsWith("[[") && segment.endsWith("]]");
    if (isCorrection) {
      return (
        <span className="glow-correction" key={`${segment}-${index}`}>
          {segment.slice(2, -2)}
        </span>
      );
    }

    return <span key={`${segment}-${index}`}>{segment}</span>;
  });
}

export function ChatMessages({ messages }: { messages: Message[] }) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const previousCountRef = useRef(0);
  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const updatePinnedState = useCallback(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const distanceFromBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const nextPinnedState = distanceFromBottom <= 56;

    setIsPinnedToBottom((current) =>
      current === nextPinnedState ? current : nextPinnedState,
    );

    if (nextPinnedState) {
      setShowJumpToLatest(false);
    }
  }, []);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "smooth") => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    element.scrollTo({ top: element.scrollHeight, behavior });
    setIsPinnedToBottom(true);
    setShowJumpToLatest(false);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const hasNewMessage = messages.length > previousCountRef.current;

    if (isPinnedToBottom) {
      scrollToLatest(hasNewMessage ? "smooth" : "auto");
    } else if (hasNewMessage) {
      setShowJumpToLatest(true);
    }

    previousCountRef.current = messages.length;
  }, [isPinnedToBottom, messages, scrollToLatest]);

  useEffect(() => {
    scrollToLatest("auto");
  }, [scrollToLatest]);

  return (
    <div className="relative flex h-full w-full max-w-[480px] min-h-0 flex-col">
      <div
        aria-atomic="false"
        aria-live={isPinnedToBottom ? "polite" : "off"}
        className="transcript-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-8 pt-4 sm:px-3"
        onScroll={updatePinnedState}
        ref={scrollRef}
        role="log"
      >
        <div className="flex min-h-full flex-col justify-end">
          <div className="flex w-full flex-col items-center gap-5 pb-6 pt-12 sm:gap-6 sm:pt-14">
            {messages.map((message, index) => {
              const totalMessages = messages.length;
              const distanceFromLatest = totalMessages - index - 1;
              const ageOpacity = Math.max(0.38, 1 - distanceFromLatest * 0.06);

              return (
                <p
                  className={`chat-text w-full animate-message-enter ${message.isUser ? "glow-user" : "glow-agent"}`}
                  key={message.id}
                  style={{
                    opacity: message.isStreaming ? 1 : ageOpacity,
                  }}
                >
                  {renderMessageText(message.text)}
                </p>
              );
            })}
          </div>
        </div>
      </div>

      <div className="transcript-fade pointer-events-none absolute inset-x-0 top-0 h-16" />
      <div className="transcript-fade transcript-fade-bottom pointer-events-none absolute inset-x-0 bottom-0 h-20" />

      {showJumpToLatest ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-6">
          <button
            className="pointer-events-auto rounded-full border border-[rgba(192,240,236,0.16)] bg-[rgba(2,8,20,0.74)] px-4 py-2 text-sm text-[rgba(192,240,236,0.84)] shadow-[0_0_20px_rgba(77,255,237,0.08)] backdrop-blur-md transition-all duration-200 ease-[ease] hover:border-[rgba(192,240,236,0.28)] hover:text-[rgba(192,240,236,0.96)] focus-visible:outline-none focus-visible:border-[rgba(192,240,236,0.36)] focus-visible:text-[rgba(192,240,236,0.96)]"
            onClick={() => scrollToLatest("smooth")}
            type="button"
          >
            jump to latest
          </button>
        </div>
      ) : null}
    </div>
  );
}
