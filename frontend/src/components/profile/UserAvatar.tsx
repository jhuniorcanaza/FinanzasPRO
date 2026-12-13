"use client";

import { useEffect, useState } from "react";
import {
  Compass,
  Crown,
  Flame,
  Gem,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";

export interface AvatarPreset {
  id: string;
  label: string;
  gradient: string;
  icon: LucideIcon;
  iconColor: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: "preset:emerald-pulse",
    label: "Esmeralda",
    gradient: "from-emerald-500 to-cyan-500",
    icon: Sparkles,
    iconColor: "text-slate-950",
  },
  {
    id: "preset:gold-crown",
    label: "Corona PRO",
    gradient: "from-amber-400 to-orange-500",
    icon: Crown,
    iconColor: "text-slate-950",
  },
  {
    id: "preset:cyber-rocket",
    label: "Cohete",
    gradient: "from-sky-500 to-indigo-600",
    icon: Rocket,
    iconColor: "text-white",
  },
  {
    id: "preset:ocean-gem",
    label: "Diamante",
    gradient: "from-cyan-400 to-blue-600",
    icon: Gem,
    iconColor: "text-slate-950",
  },
  {
    id: "preset:violet-bolt",
    label: "Rayo",
    gradient: "from-violet-500 to-fuchsia-600",
    icon: Zap,
    iconColor: "text-white",
  },
  {
    id: "preset:sunset-flame",
    label: "Fuego",
    gradient: "from-rose-500 to-amber-500",
    icon: Flame,
    iconColor: "text-white",
  },
  {
    id: "preset:mint-shield",
    label: "Escudo",
    gradient: "from-teal-400 to-emerald-600",
    icon: Shield,
    iconColor: "text-slate-950",
  },
  {
    id: "preset:rose-star",
    label: "Estrella",
    gradient: "from-pink-500 to-rose-600",
    icon: Star,
    iconColor: "text-white",
  },
  {
    id: "preset:sky-compass",
    label: "Brújula",
    gradient: "from-blue-500 to-cyan-400",
    icon: Compass,
    iconColor: "text-slate-950",
  },
  {
    id: "preset:amber-trophy",
    label: "Meta",
    gradient: "from-yellow-400 to-emerald-500",
    icon: Trophy,
    iconColor: "text-slate-950",
  },
];

const PRESET_MAP = new Map(AVATAR_PRESETS.map((p) => [p.id, p]));

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<
  AvatarSize,
  { box: string; icon: string; text: string }
> = {
  xs: { box: "h-7 w-7", icon: "h-3.5 w-3.5", text: "text-[10px]" },
  sm: { box: "h-9 w-9", icon: "h-4 w-4", text: "text-xs" },
  md: { box: "h-10 w-10", icon: "h-5 w-5", text: "text-xs" },
  lg: { box: "h-12 w-12", icon: "h-6 w-6", text: "text-sm" },
  xl: { box: "h-20 w-20", icon: "h-9 w-9", text: "text-xl" },
};

interface UserAvatarProps {
  avatarUrl?: string | null;
  name?: string | null;
  size?: AvatarSize;
  className?: string;
}

export function UserAvatar({
  avatarUrl,
  name,
  size = "sm",
  className = "",
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const s = SIZE_CLASSES[size];
  const cleanName = (name || "U").trim();
  const initials =
    cleanName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";

  if (avatarUrl && avatarUrl.startsWith("preset:")) {
    const preset = PRESET_MAP.get(avatarUrl);
    if (preset) {
      const Icon = preset.icon;
      return (
        <div
          className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${preset.gradient} ring-1 ring-white/15 ${s.box} ${className}`}
        >
          <Icon className={`${s.icon} ${preset.iconColor}`} />
        </div>
      );
    }
  }

  if (avatarUrl && avatarUrl.startsWith("https://") && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={cleanName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`shrink-0 rounded-full object-cover ring-1 ring-emerald-500/35 ${s.box} ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-bold text-emerald-300 ring-1 ring-emerald-500/30 ${s.box} ${s.text} ${className}`}
    >
      {initials}
    </div>
  );
}
