"use client";

import {
  Banknote,
  CreditCard,
  Landmark,
  PiggyBank,
  Smartphone,
  Wallet,
} from "lucide-react";

interface AccountIconProps {
  icon?: string;
  className?: string;
}

export function AccountIcon({
  icon = "wallet",
  className = "h-5 w-5",
}: AccountIconProps) {
  switch (icon) {
    case "landmark":
      return <Landmark className={className} />;
    case "banknote":
      return <Banknote className={className} />;
    case "smartphone":
      return <Smartphone className={className} />;
    case "credit-card":
      return <CreditCard className={className} />;
    case "piggy-bank":
      return <PiggyBank className={className} />;
    default:
      return <Wallet className={className} />;
  }
}
