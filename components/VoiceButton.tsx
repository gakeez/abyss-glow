"use client";

export function VoiceButton({
  isActive,
  onClick,
}: {
  isActive: boolean;
  onClick: () => void;
}) {
  const borderColor = isActive ? "#4DFFED" : "rgba(77,255,237,0.4)";

  return (
    <div className="relative flex items-center justify-center">
      {isActive ? (
        <>
          <span
            aria-hidden="true"
            className="absolute rounded-full border animate-voice-ripple"
            style={{
              width: 72,
              height: 72,
              borderColor: "rgba(77,255,237,0.28)",
            }}
          />
          <span
            aria-hidden="true"
            className="absolute rounded-full border animate-voice-ripple"
            style={{
              width: 72,
              height: 72,
              borderColor: "rgba(77,255,237,0.18)",
              animationDelay: "0.5s",
            }}
          />
        </>
      ) : null}

      <button
        aria-label={isActive ? "End conversation" : "Start conversation"}
        className="voice-surface relative z-10 flex items-center justify-center rounded-full transition-all duration-300 ease-[ease] focus-visible:outline-none"
        onClick={onClick}
        style={{
          width: 72,
          height: 72,
          border: `2px solid ${borderColor}`,
          opacity: isActive ? 1 : 0.4,
          boxShadow: isActive
            ? "0 0 20px rgba(77,255,237,0.4), inset 0 0 20px rgba(77,255,237,0.1)"
            : "0 0 10px rgba(77,255,237,0.15)",
        }}
        type="button"
      >
        <span
          aria-hidden="true"
          className="rounded-full transition-all duration-300 ease-[ease]"
          style={{
            width: isActive ? 24 : 20,
            height: isActive ? 24 : 20,
            background: isActive
              ? "rgba(77,255,237,0.8)"
              : "rgba(77,255,237,0.4)",
            boxShadow: isActive ? "0 0 12px rgba(77,255,237,0.6)" : "none",
          }}
        />
      </button>
    </div>
  );
}
