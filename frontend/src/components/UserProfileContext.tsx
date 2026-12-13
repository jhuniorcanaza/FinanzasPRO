"use client";

import { createContext, useContext } from "react";
import type { ReminderItem, UserProfile } from "@/types/finance";

interface UserProfileContextValue {
  profile: UserProfile | null;
  loading: boolean;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  totalBalanceBob: number;
  totalBalanceUsd: number;
  dueReminders: ReminderItem[];
  refreshProfile: () => Promise<void>;
  refreshShellStats: () => Promise<void>;
}

export const UserProfileContext = createContext<UserProfileContextValue>({
  profile: null,
  loading: true,
  privacyMode: false,
  togglePrivacyMode: () => {},
  totalBalanceBob: 0,
  totalBalanceUsd: 0,
  dueReminders: [],
  refreshProfile: async () => {},
  refreshShellStats: async () => {},
});

export function useUserProfile() {
  return useContext(UserProfileContext);
}
