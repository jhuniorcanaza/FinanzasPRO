import React from "react";

type FinlyLogoSize = "sm" | "md" | "lg" | "xl";

const SIZE_MAP: Record<FinlyLogoSize, { icon: string; text: string; gap: string }> = {
  sm: { icon: "h-7 w-7", text: "text-base", gap: "gap-2" },
  md: { icon: "h-9 w-9", text: "text-lg", gap: "gap-2.5" },
  lg: { icon: "h-11 w-11", text: "text-2xl", gap: "gap-3" },
  xl: { icon: "h-16 w-16", text: "text-3xl", gap: "gap-3.5" },
};

interface FinlyLogoProps {
  size?: FinlyLogoSize;
  showText?: boolean;
  className?: string;
}

export function FinlyLogo({
  size = "md",
  showText = true,
  className = "",
}: FinlyLogoProps) {
  const s = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center ${s.gap} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/finly-logo.png"
        alt="Finly"
        className={`${s.icon} shrink-0 select-none object-contain drop-shadow-[0_4px_12px_rgba(16,185,129,0.25)]`}
      />
      {showText && (
        <span className={`${s.text} font-extrabold tracking-tight text-white`}>
          Fin<span className="finly-wordmark-accent">ly</span>
        </span>
      )}
    </span>
  );
}
