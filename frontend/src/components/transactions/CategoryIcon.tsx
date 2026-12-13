"use client";

import {
  Briefcase,
  Bus,
  Coffee,
  Gamepad2,
  GraduationCap,
  Heart,
  Home,
  PlusCircle,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Utensils,
  Zap,
} from "lucide-react";

interface CategoryIconProps {
  icon?: string;
  className?: string;
}

export const CATEGORY_ICONS = [
  "bus",
  "utensils",
  "zap",
  "heart",
  "sparkles",
  "shopping-bag",
  "coffee",
  "home",
  "smartphone",
  "gamepad-2",
  "graduation-cap",
  "briefcase",
  "plus-circle",
  "tag",
];

export function CategoryIcon({
  icon = "tag",
  className = "h-4 w-4",
}: CategoryIconProps) {
  switch (icon) {
    case "bus":
      return <Bus className={className} />;
    case "utensils":
      return <Utensils className={className} />;
    case "zap":
      return <Zap className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "shopping-bag":
      return <ShoppingBag className={className} />;
    case "coffee":
      return <Coffee className={className} />;
    case "home":
      return <Home className={className} />;
    case "smartphone":
      return <Smartphone className={className} />;
    case "gamepad-2":
      return <Gamepad2 className={className} />;
    case "graduation-cap":
      return <GraduationCap className={className} />;
    case "briefcase":
      return <Briefcase className={className} />;
    case "plus-circle":
      return <PlusCircle className={className} />;
    default:
      return <Tag className={className} />;
  }
}
