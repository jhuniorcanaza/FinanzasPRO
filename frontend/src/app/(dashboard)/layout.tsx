"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Check,
  Crown,
  Eye,
  EyeOff,
  HandCoins,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Pencil,
  Plus,
  Receipt,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { FinlyAiDrawer } from "@/components/ai/FinlyAiDrawer";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { ThemeToggleButton } from "@/components/ThemeProvider";
import { ProfileSettingsModal } from "@/components/profile/ProfileSettingsModal";
import { UserAvatar } from "@/components/profile/UserAvatar";
import { UserProfileContext } from "@/components/UserProfileContext";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import {
  apiFetch,
  clearApiCache,
  getBrowserTimeZone,
  prefetchApi,
} from "@/lib/api";
import {
  formatDateTime,
  formatFriendlyTimeZone,
  formatMoney,
  maskMoneyInText,
} from "@/lib/format";
import {
  inferReminderHref,
  playNotificationChime,
  showClickableNotification,
} from "@/lib/sound";
import { createClient } from "@/lib/supabase/client";
import type {
  AccountsResponse,
  AutoReminderAlert,
  CategoryItem,
  ReminderItem,
  RemindersResponse,
  UserProfile,
} from "@/types/finance";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  requiresResale?: boolean;
  showDueBadge?: boolean;
  showBillsBadge?: boolean;
  freeOnly?: boolean;
  adminOnly?: boolean;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    title: "General",
    items: [
      { href: "/dashboard", label: "Panel General", icon: LayoutDashboard },
      { href: "/accounts", label: "Cuentas y Bancos", icon: Landmark },
    ],
  },
  {
    title: "Mi Dinero",
    items: [
      { href: "/transactions", label: "Movimientos", icon: ArrowLeftRight },
      { href: "/categories", label: "Categorías y Topes", icon: LayoutGrid },
    ],
  },
  {
    title: "Planificación y Pagos",
    items: [
      { href: "/bills", label: "Servicios y Fijos", icon: Receipt, showBillsBadge: true },
      { href: "/goals", label: "Objetivos", icon: Target },
      { href: "/debts", label: "Deudas y Préstamos", icon: HandCoins },
      { href: "/reminders", label: "Recordatorios", icon: Bell, showDueBadge: true },
    ],
  },
  {
    title: "Negocio",
    items: [
      { href: "/resale", label: "Inventario y Ventas", icon: Package, requiresResale: true },
    ],
  },
  {
    title: "Cuenta",
    items: [
      { href: "/upgrade", label: "Mejorar a PRO", icon: Crown, freeOnly: true },
      { href: "/admin", label: "Admin SaaS", icon: Shield, adminOnly: true },
    ],
  },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [privacyMode, setPrivacyMode] = useState(false);

  const [totalBalanceBob, setTotalBalanceBob] = useState(0);
  const [totalBalanceUsd, setTotalBalanceUsd] = useState(0);
  const [accountsCache, setAccountsCache] = useState<AccountsResponse | null>(
    null,
  );
  const [categoriesCache, setCategoriesCache] = useState<CategoryItem[]>([]);
  const [dueReminders, setDueReminders] = useState<ReminderItem[]>([]);
  const [autoAlerts, setAutoAlerts] = useState<AutoReminderAlert[]>([]);

  // UI overlays
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shellToast, setShellToast] = useState<string | null>(null);

  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setShellToast(msg);
    window.setTimeout(() => {
      setShellToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Load saved privacy toggle & register PWA Service Worker
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("fp_privacy_mode");
      if (saved === "1") setPrivacyMode(true);
    } catch {}

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("fp_privacy_mode", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const triggerBrowserNotifications = useCallback(
    (dueList: ReminderItem[], autoList: AutoReminderAlert[] = []) => {
      if (typeof window === "undefined") return;

      let triggeredAny = false;
      let hasUrgent = false;

      for (const alert of autoList) {
        const key = `auto:${alert.id}`;
        if (notifiedIdsRef.current.has(key)) continue;
        notifiedIdsRef.current.add(key);
        triggeredAny = true;
        if (alert.isOverdue) hasUrgent = true;
        void showClickableNotification({
          title: `Finly: ${alert.title}`,
          body: `${alert.subtitle} · Toca para abrir`,
          href: alert.href,
          tag: key,
          onNavigate: (href) => router.push(href),
        });
      }

      for (const r of dueList) {
        if (notifiedIdsRef.current.has(r.id)) continue;
        notifiedIdsRef.current.add(r.id);
        triggeredAny = true;
        const targetHref = inferReminderHref(r.title, r.notes);
        void showClickableNotification({
          title: `Finly: ${r.title}`,
          body: `${r.notes || "Tienes un recordatorio financiero pendiente."} · Toca para abrir`,
          href: targetHref,
          tag: `rem:${r.id}`,
          onNavigate: (href) => router.push(href),
        });
      }

      if (triggeredAny) {
        playNotificationChime(hasUrgent);
      }
    },
    [router],
  );

  const refreshShellStats = useCallback(async () => {
    try {
      const [accs, reminders] = await Promise.all([
        apiFetch<AccountsResponse>("/accounts"),
        apiFetch<RemindersResponse>("/reminders"),
      ]);
      setAccountsCache(accs);
      setTotalBalanceBob(accs.summary.totalsByCurrency.BOB ?? 0);
      setTotalBalanceUsd(accs.summary.totalsByCurrency.USD ?? 0);
      const due = reminders.items.filter((item) => item.isDue);
      const auto = reminders.autoAlerts ?? [];
      setDueReminders(due);
      setAutoAlerts(auto);
      triggerBrowserNotifications(due, auto);
    } catch {}
  }, [triggerBrowserNotifications]);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await apiFetch<UserProfile>("/auth/me");
      setProfile(res);

      // Sync browser timezone automatically if different
      const localTz = getBrowserTimeZone();
      if (localTz && res.timezone && res.timezone !== localTz) {
        apiFetch("/auth/preferences", {
          method: "PATCH",
          body: JSON.stringify({ timezone: localTz }),
        }).catch(() => {});
      }
    } catch {
      // Mantiene navegación disponible
    } finally {
      setProfileLoading(false);
    }
  }, []);

  // Load profile & shell stats ONCE on mount (not on every route navigation!)
  useEffect(() => {
    refreshProfile();
    refreshShellStats();
  }, [refreshProfile, refreshShellStats]);

  // Guide brand-new users with 0 accounts through 20s onboarding
  useEffect(() => {
    if (
      profile &&
      profile.accountsCount === 0 &&
      pathname !== "/onboarding" &&
      pathname !== "/accounts" &&
      pathname !== "/admin"
    ) {
      router.replace("/onboarding");
    }
  }, [profile, pathname, router]);

  // Poll due reminders & automatic bills/debts alerts every 90s while app is open
  useEffect(() => {
    const timer = window.setInterval(() => {
      apiFetch<RemindersResponse>("/reminders", { forceRefresh: true })
        .then((res) => {
          const due = res.items.filter((r) => r.isDue);
          const auto = res.autoAlerts ?? [];
          setDueReminders(due);
          setAutoAlerts(auto);
          triggerBrowserNotifications(due, auto);
        })
        .catch(() => {});
    }, 90_000);
    return () => window.clearInterval(timer);
  }, [triggerBrowserNotifications]);

  const prefetchRouteData = useCallback(
    (href: string) => {
      const cur = profile?.defaultCurrency ?? "BOB";
      switch (href) {
        case "/dashboard":
          prefetchApi("/accounts");
          prefetchApi("/categories");
          prefetchApi(`/transactions/analytics?period=month&currency=${cur}&scope=PERSONAL`);
          prefetchApi("/transactions?period=all&limit=6");
          prefetchApi(`/goals?currency=${cur}`);
          prefetchApi(`/debts?currency=${cur}`);
          break;
        case "/accounts":
          prefetchApi("/accounts?includeArchived=false");
          prefetchApi("/accounts/transfers/recent?limit=15");
          break;
        case "/transactions":
          prefetchApi("/accounts");
          prefetchApi("/categories");
          prefetchApi("/transactions?period=today&scope=ALL&limit=60");
          prefetchApi(`/transactions/analytics?period=today&currency=${cur}&scope=PERSONAL`);
          break;
        case "/categories":
          prefetchApi("/categories");
          prefetchApi("/accounts");
          break;
        case "/resale":
          prefetchApi("/accounts");
          prefetchApi(`/resale?status=ALL&currency=${cur}`);
          break;
        case "/goals":
        case "/bills":
          prefetchApi(`/goals?currency=${cur}`);
          prefetchApi("/accounts");
          break;
        case "/debts":
          prefetchApi(`/debts?currency=${cur}`);
          prefetchApi("/accounts");
          break;
        case "/reminders":
          prefetchApi("/reminders");
          break;
      }
    },
    [profile?.defaultCurrency],
  );

  // Close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
    setBellOpen(false);
  }, [pathname]);

  async function openQuickTransaction() {
    try {
      const [accs, cats] = await Promise.all([
        accountsCache ? Promise.resolve(accountsCache) : apiFetch<AccountsResponse>("/accounts"),
        categoriesCache.length > 0
          ? Promise.resolve(categoriesCache)
          : apiFetch<CategoryItem[]>("/categories"),
      ]);
      setAccountsCache(accs);
      setCategoriesCache(cats);
      if (accs.accounts.filter((a) => !a.isArchived).length === 0) {
        router.push("/accounts");
        return;
      }
      setQuickTxOpen(true);
    } catch {
      router.push("/transactions");
    }
  }

  async function openAiAssistant() {
    setAiOpen(true);
    try {
      const [accs, cats] = await Promise.all([
        accountsCache ? Promise.resolve(accountsCache) : apiFetch<AccountsResponse>("/accounts"),
        categoriesCache.length > 0
          ? Promise.resolve(categoriesCache)
          : apiFetch<CategoryItem[]>("/categories"),
      ]);
      setAccountsCache(accs);
      setCategoriesCache(cats);
    } catch {}
  }

  async function handleAckReminder(id: string) {
    try {
      await apiFetch(`/reminders/${id}/acknowledge`, { method: "POST" });
      setDueReminders((prev) => prev.filter((r) => r.id !== id));
      showToast("Recordatorio marcado como visto.");
    } catch {}
  }

  async function handleShare() {
    const shareUrl = window.location.origin;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Finly",
          text: "Organiza tus cuentas, gastos, inventario y objetivos de ahorro en un solo lugar.",
          url: shareUrl,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Enlace copiado para compartir con tus amigos.");
    } catch {
      showToast(`Comparte este enlace: ${shareUrl}`);
    }
  }

  async function handleLogout() {
    clearApiCache();
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {}
    router.push("/login");
    router.refresh();
  }

  const totalAlertsCount = dueReminders.length + autoAlerts.length;
  const billsAlertCount = autoAlerts.filter((a) => a.kind === "BILL").length;

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    title: group.title,
    items: group.items.filter((item) => {
      if (item.adminOnly && profile?.role !== "ADMIN") return false;
      if (item.freeOnly && (!profile || profile.plan === "PRO")) return false;
      if (item.requiresResale && profile && !profile.resaleModuleEnabled)
        return false;
      return true;
    }),
  })).filter((group) => group.items.length > 0);

  const displayName =
    profile?.nickname ||
    profile?.fullName ||
    profile?.email?.split("@")[0] ||
    "Usuario";

  const showFloatingAdd =
    pathname !== "/onboarding" &&
    pathname !== "/admin" &&
    pathname !== "/upgrade";

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto pr-0.5">
      <div>
        {/* Brand + Profile + Live Balance (inspired by user's screenshot 2) */}
        <div className="mb-5 border-b border-slate-800/80 pb-4">
          <div className="mb-3 flex items-center justify-between px-1">
            <Link
              href="/dashboard"
              className="transition hover:opacity-90"
            >
              <FinlyLogo size="sm" />
            </Link>
            <div className="flex items-center gap-1.5">
              {profile && (
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    profile.plan === "PRO"
                      ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                      : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {profile.plan}
                </span>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {profile && (
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 transition hover:border-emerald-500/35">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="group relative shrink-0 rounded-full focus:outline-none"
                  title="Cambiar avatar o editar Mi Perfil"
                >
                  <UserAvatar
                    avatarUrl={profile.avatarUrl}
                    name={displayName}
                    size="md"
                  />
                  <span className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-slate-900 bg-slate-800 text-slate-300 transition group-hover:bg-emerald-500 group-hover:text-slate-950">
                    <Pencil className="h-2.5 w-2.5" />
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="block w-full truncate text-left text-xs font-semibold text-white hover:text-emerald-300"
                    title="Editar Mi Perfil"
                  >
                    {displayName}
                  </button>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="text-xs font-bold text-emerald-400">
                      Balance:{" "}
                      {formatMoney(
                        profile.defaultCurrency === "USD"
                          ? totalBalanceUsd
                          : totalBalanceBob,
                        profile.defaultCurrency,
                        privacyMode,
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={togglePrivacyMode}
                      className="text-slate-400 hover:text-white"
                      title={
                        privacyMode
                          ? "Mostrar saldos"
                          : "Modo privacidad (ocultar saldos)"
                      }
                    >
                      {privacyMode ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Grouped Navigation Sections (1-click access, clear visual hierarchy) */}
        <nav className="space-y-4">
          {visibleNavGroups.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onMouseEnter={() => prefetchRouteData(item.href)}
                      onTouchStart={() => prefetchRouteData(item.href)}
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                        active
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "text-slate-400 hover:bg-slate-800/60 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.showDueBadge && totalAlertsCount > 0 && (
                        <span className="shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {totalAlertsCount}
                        </span>
                      )}
                      {item.showBillsBadge && billsAlertCount > 0 && (
                        <span className="shrink-0 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          {billsAlertCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Footer utilities */}
      <div className="mt-6 space-y-1 border-t border-slate-800/80 pt-3">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <Settings className="h-4 w-4" />
          Mi Perfil y Ajustes
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <Share2 className="h-4 w-4" />
          Compartir con amigos
        </button>

        <Link
          href="/upgrade"
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <HelpCircle className="h-4 w-4" />
          Soporte y Planes
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-rose-400"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>

        <div className="mt-2 border-t border-slate-800/70 px-3 pt-2.5 text-[10px] text-slate-500">
          <div className="flex items-center gap-2">
            <Link href="/privacidad" className="hover:text-emerald-400">
              Privacidad
            </Link>
            <span>·</span>
            <Link href="/terminos" className="hover:text-emerald-400">
              Términos
            </Link>
          </div>
          <p className="mt-1">
            by <span className="font-semibold text-slate-400">Jhunior Sonco</span>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <UserProfileContext.Provider
      value={{
        profile,
        loading: profileLoading,
        privacyMode,
        togglePrivacyMode,
        totalBalanceBob,
        totalBalanceUsd,
        dueReminders,
        autoAlerts,
        refreshProfile,
        refreshShellStats,
      }}
    >
      <div className="flex min-h-screen flex-col md:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-800 bg-[#0f1522] p-4 md:block">
          <div className="sticky top-4 h-[calc(100vh-2rem)]">
            {sidebarContent}
          </div>
        </aside>

        {/* Mobile Drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={() => setDrawerOpen(false)}
            />
            <aside className="relative z-10 h-full w-72 max-w-[85vw] overflow-y-auto border-r border-slate-800 bg-[#0f1522] p-4 shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar (Mobile menu + Finly IA + Theme + Privacy Eye + Notification Bell + Avatar) */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0f17]/90 px-3 py-2.5 backdrop-blur-md sm:px-4 sm:py-3 md:px-8">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-200 hover:text-white md:hidden"
                aria-label="Abrir menú"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link
                href="/dashboard"
                className="shrink-0 md:hidden"
              >
                <FinlyLogo size="sm" />
              </Link>
              <p className="hidden text-xs text-slate-400 md:block">
                Hora local:{" "}
                <span className="font-medium text-slate-300">
                  {formatFriendlyTimeZone(getBrowserTimeZone())}
                </span>
              </p>
            </div>

            <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
              {pathname !== "/onboarding" && (
                <button
                  type="button"
                  onClick={openAiAssistant}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/15 to-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:border-emerald-500 hover:from-emerald-500/25 hover:to-cyan-500/25 sm:gap-1.5 sm:px-3"
                  title="Abrir Finly IA (Voz y Texto)"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="sm:hidden">IA</span>
                  <span className="hidden sm:inline">Finly IA</span>
                </button>
              )}

              <ThemeToggleButton />

              <button
                type="button"
                onClick={togglePrivacyMode}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-medium transition sm:px-2.5 ${
                  privacyMode
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-slate-800 bg-slate-900 text-slate-300 hover:text-white"
                }`}
                title="Ocultar o mostrar saldos"
              >
                {privacyMode ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                <span className="hidden lg:inline">
                  {privacyMode ? "Saldos ocultos" : "Privacidad"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setBellOpen((prev) => !prev)}
                className="relative rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:border-slate-600 hover:text-white"
                aria-label="Notificaciones y recordatorios"
              >
                <Bell className="h-4 w-4" />
                {totalAlertsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {totalAlertsCount}
                  </span>
                )}
              </button>

              {profile && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="shrink-0 rounded-full transition hover:opacity-90"
                  title={`Mi Perfil (${displayName})`}
                  aria-label="Abrir Mi Perfil"
                >
                  <UserAvatar
                    avatarUrl={profile.avatarUrl}
                    name={displayName}
                    size="xs"
                  />
                </button>
              )}

              {/* Notification Bell Popover (mobile full-width safe margins + desktop dropdown) */}
              {bellOpen && (
                <div className="fixed top-16 right-3 left-3 z-40 max-h-[75dvh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-4 shadow-2xl sm:absolute sm:top-12 sm:right-0 sm:left-auto sm:w-96">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-white">
                      Avisos y vencimientos ({totalAlertsCount})
                    </h3>
                    <Link
                      href="/reminders"
                      onClick={() => setBellOpen(false)}
                      className="text-[11px] font-medium text-emerald-400 hover:underline"
                    >
                      Ver todos →
                    </Link>
                  </div>

                  {totalAlertsCount === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      Todo al día. No tienes pagos vencidos ni recordatorios
                      pendientes ahora.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {autoAlerts.map((alert) => (
                        <Link
                          key={alert.id}
                          href={alert.href}
                          onClick={() => setBellOpen(false)}
                          className={`flex items-start justify-between gap-2.5 rounded-xl border p-2.5 transition ${
                            alert.isOverdue
                              ? "border-rose-500/35 bg-rose-500/10 hover:border-rose-400/60"
                              : "border-amber-500/35 bg-amber-500/10 hover:border-amber-400/60"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  alert.isOverdue
                                    ? "text-rose-400"
                                    : "text-amber-400"
                                }`}
                              />
                              <p className="truncate text-xs font-semibold text-white">
                                {alert.title}
                              </p>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-300">
                              {maskMoneyInText(alert.subtitle, privacyMode)}
                            </p>
                            <p className="mt-0.5 text-[11px] font-semibold text-emerald-400">
                              {formatMoney(
                                alert.amount,
                                alert.currency,
                                privacyMode,
                              )}
                            </p>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-slate-950">
                            {alert.actionLabel || "Ir"}
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </Link>
                      ))}

                      {dueReminders.map((r) => {
                        const targetHref = inferReminderHref(r.title, r.notes);
                        return (
                          <div
                            key={r.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5"
                          >
                            <Link
                              href={targetHref}
                              onClick={() => setBellOpen(false)}
                              className="min-w-0 flex-1 hover:opacity-85"
                            >
                              <p className="text-xs font-semibold text-white">
                                {r.title}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {formatDateTime(r.remindAt)} · Ir →
                              </p>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleAckReminder(r.id)}
                              className="shrink-0 rounded-lg bg-emerald-500/15 p-1.5 text-emerald-300 hover:bg-emerald-500/25"
                              title="Marcar visto"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          {shellToast && (
            <div className="mx-5 mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-300 md:mx-8">
              {shellToast}
            </div>
          )}

          <main className="flex-1 p-4 pb-40 sm:p-5 sm:pb-40 md:p-8 md:pb-36">
            {children}
          </main>
        </div>

        {/* Global Floating Buttons: Finly IA + Quick Add (+) */}
        {showFloatingAdd && (
          <div className="fixed right-3.5 bottom-3.5 z-40 flex flex-col items-center gap-2 sm:right-5 sm:bottom-5 sm:gap-2.5">
            <button
              type="button"
              onClick={openAiAssistant}
              className="preserve-white flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-lg shadow-emerald-500/30 transition hover:scale-105 active:scale-95"
              title="Finly IA — Habla o escribe tus gastos y consultas"
              aria-label="Abrir Finly IA"
            >
              <Sparkles className="h-5 w-5 stroke-[2.2]" />
            </button>
            <button
              type="button"
              onClick={openQuickTransaction}
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400 text-slate-950 shadow-xl shadow-amber-500/30 transition hover:scale-105 hover:bg-amber-300 active:scale-95"
              title="Registrar gasto o ingreso rápido"
              aria-label="Registrar gasto o ingreso rápido"
            >
              <Plus className="h-7 w-7 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* Finly IA Assistant Drawer (Voice + Text) */}
        <FinlyAiDrawer
          open={aiOpen}
          accounts={accountsCache?.accounts ?? []}
          categories={categoriesCache}
          defaultCurrency={profile?.defaultCurrency || "BOB"}
          userName={displayName}
          onClose={() => setAiOpen(false)}
          onActionSaved={(msg) => {
            showToast(msg);
            refreshShellStats();
            router.refresh();
          }}
        />

        {/* Global Quick Transaction Modal */}
        <TransactionFormModal
          open={quickTxOpen}
          initialType="EXPENSE"
          accounts={accountsCache?.accounts ?? []}
          categories={categoriesCache}
          onClose={() => setQuickTxOpen(false)}
          onSaved={(msg) => {
            showToast(msg);
            refreshShellStats();
            router.refresh();
          }}
        />

        {/* Mi Perfil & Avatar Settings Modal */}
        <ProfileSettingsModal
          open={settingsOpen}
          profile={profile}
          onClose={() => setSettingsOpen(false)}
          onUpdated={(updated, msg) => {
            setProfile(updated);
            showToast(msg);
          }}
        />
      </div>
    </UserProfileContext.Provider>
  );
}
