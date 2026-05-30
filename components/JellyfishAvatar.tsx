"use client";

export function JellyfishAvatar({
  isSpeaking,
  isDimmed,
}: {
  isSpeaking: boolean;
  isDimmed: boolean;
}) {
  return (
    <div className="relative flex h-[35vh] min-h-[220px] w-full items-center justify-center">
      <div
        className="jellyfish-float relative"
        style={{
          opacity: isDimmed ? 0.68 : 1,
          transition: "opacity 300ms ease",
        }}
      >
        <div
          className="jellyfish-scale relative"
          style={{
            transform: `scale(${isSpeaking ? 1.08 : 1})`,
          }}
        >
          <div className="jellyfish-aura" />
          <img
            src="/jellyfish-avatar.png"
            alt=""
            aria-hidden="true"
            className="jellyfish-image"
            draggable={false}
          />
          {isSpeaking ? <div className="jellyfish-voice-glow" /> : null}
        </div>
      </div>
    </div>
  );
}
