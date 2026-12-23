"use client";

import {
  Car,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  Plane,
  Shield,
  Smartphone,
  Sparkles,
  Target,
} from "lucide-react";

export const GOAL_ICONS = [
  "smartphone",
  "target",
  "laptop",
  "shield",
  "car",
  "plane",
  "home",
  "graduation-cap",
  "heart",
  "sparkles",
];

export function GoalIcon({
  icon = "target",
  className = "h-5 w-5",
}: {
  icon?: string;
  className?: string;
}) {
  switch (icon) {
    case "smartphone":
      return <Smartphone className={className} />;
    case "laptop":
      return <Laptop className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "car":
      return <Car className={className} />;
    case "plane":
      return <Plane className={className} />;
    case "home":
      return <Home className={className} />;
    case "graduation-cap":
      return <GraduationCap className={className} />;
    case "heart":
      return <Heart className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    default:
      return <Target className={className} />;
  }
}
