"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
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
  Plus,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { FinlyAiDrawer } from "@/components/ai/FinlyAiDrawer";
import { FinlyLogo } from "@/components/brand/FinlyLogo";
import { UserProfileContext } from "@/components/UserProfileContext";
import { TransactionFormModal } from "@/components/transactions/TransactionFormModal";
import { apiFetch, getBrowserTimeZone } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type {
  AccountsResponse,
  CategoryItem,
  Currency,
  ReminderItem,
  RemindersResponse,
  UserProfile,
} from "@/types/finance";

const BASE_NAV_ITEMS = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard },
  { href: "/accounts", label: "Cuentas y Bancos", icon: Landmark },
  { href: "/transactions", label: "Movimientos", icon: ArrowLeftRight },
  { href: "/categories", label: "Categorías", icon: LayoutGrid },
  { href: "/resale", label: "Inventario", icon: Package, requiresResale: true },
  { href: "/goals", label: "Objetivos y Fijos", icon: Target },
  { href: "/debts", label: "Deudas", icon: HandCoins },
  { href: "/reminders", label: "Recordatorios", icon: Bell, showDueBadge: true },
  { href: "/upgrade", label: "Mejorar a PRO", icon: Crown, freeOnly: true },
  { href: "/admin", label: "Admin SaaS", icon: Shield, adminOnly: true },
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

  // UI overlays
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shellToast, setShellToast] = useState<string | null>(null);

  // Preferences form
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefName, setPrefName] = useState("");
  const [prefCurrency, setPrefCurrency] = useState<Currency>("BOB");
  const [prefResale, setPrefResale] = useState(true);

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

  const triggerBrowserNotifications = useCallback((dueList: ReminderItem[]) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    for (const r of dueList) {
      if (notifiedIdsRef.current.has(r.id)) continue;
      notifiedIdsRef.current.add(r.id);
      try {
        new Notification(`Finly: ${r.title}`, {
          body: r.notes || "Tienes un recordatorio financiero pendiente.",
          icon: "/icon-192.png",
        });
      } catch {}
    }
  }, []);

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
      setDueReminders(due);
      triggerBrowserNotifications(due);
    } catch {}
  }, [triggerBrowserNotifications]);

  const refreshProfile = useCallback(async () => {
    try {
      const res = await apiFetch<UserProfile>("/auth/me");
      setProfile(res);
      setPrefName(res.fullName || "");
      setPrefCurrency(res.defaultCurrency);
      setPrefResale(res.resaleModuleEnabled);

      // Sync browser timezone automatically if different
      const localTz = getBrowserTimeZone();
      if (localTz && res.timezone && res.timezone !== localTz) {
        apiFetch("/auth/preferences", {
          method: "PATCH",
          body: JSON.stringify({ timezone: localTz }),
        }).catch(() => {});
      }

      // Guide brand-new users with 0 accounts through 20s onboarding
      if (
        res.accountsCount === 0 &&
        pathname !== "/onboarding" &&
        pathname !== "/accounts" &&
        pathname !== "/admin"
      ) {
        router.replace("/onboarding");
      }
    } catch {
      // Mantiene navegación disponible
    } finally {
      setProfileLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    refreshProfile();
    refreshShellStats();
  }, [refreshProfile, refreshShellStats]);

  // Poll due reminders every 60s while app is open
  useEffect(() => {
    const timer = window.setInterval(() => {
      apiFetch<RemindersResponse>("/reminders")
        .then((res) => {
          const due = res.items.filter((r) => r.isDue);
          setDueReminders(due);
          triggerBrowserNotifications(due);
        })
        .catch(() => {});
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [triggerBrowserNotifications]);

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
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {}
    router.push("/login");
    router.refresh();
  }

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const updated = await apiFetch<UserProfile>("/auth/preferences", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: prefName.trim() || undefined,
          defaultCurrency: prefCurrency,
          resaleModuleEnabled: prefResale,
          timezone: getBrowserTimeZone(),
        }),
      });
      setProfile(updated);
      setSettingsOpen(false);
      showToast("Preferencias actualizadas.");
    } finally {
      setSavingPrefs(false);
    }
  }

  const visibleNav = BASE_NAV_ITEMS.filter((item) => {
    if (item.adminOnly && profile?.role !== "ADMIN") return false;
    if (item.freeOnly && profile?.plan === "PRO") return false;
    if (item.requiresResale && profile && !profile.resaleModuleEnabled)
      return false;
    return true;
  });

  const displayName =
    profile?.fullName || profile?.email?.split("@")[0] || "Usuario";
  const initials = displayName
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const showFloatingAdd =
    pathname !== "/onboarding" &&
    pathname !== "/admin" &&
    pathname !== "/upgrade";

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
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
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">
                  {initials || "U"}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {displayName}
                  </p>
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

        {/* Navigation links */}
        <nav className="space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.showDueBadge && dueReminders.length > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {dueReminders.length}
                  </span>
                )}
              </Link>
            );
          })}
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
          Ajustes y zona horaria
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
            <aside className="relative z-10 h-full w-72 overflow-y-auto border-r border-slate-800 bg-[#0f1522] p-4 shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar (Mobile menu + Privacy Eye + Notification Bell) */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#0b0f17]/90 px-4 py-3 backdrop-blur-md md:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-200 hover:text-white md:hidden"
                aria-label="Abrir menú"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link
                href="/dashboard"
                className="md:hidden"
              >
                <FinlyLogo size="sm" />
              </Link>
              <p className="hidden text-xs text-slate-400 md:block">
                Hora local:{" "}
                <span className="font-medium text-slate-300">
                  {getBrowserTimeZone()}
                </span>
              </p>
            </div>

            <div className="relative flex items-center gap-2">
              {pathname !== "/onboarding" && (
                <button
                  type="button"
                  onClick={openAiAssistant}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 to-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:border-emerald-400 hover:from-emerald-500/25 hover:to-cyan-500/25"
                  title="Abrir Finly IA (Voz y Texto)"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Finly IA</span>
                </button>
              )}

              <button
                type="button"
                onClick={togglePrivacyMode}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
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
                <span className="hidden sm:inline">
                  {privacyMode ? "Saldos ocultos" : "Privacidad"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setBellOpen((prev) => !prev)}
                className="relative rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:border-slate-600 hover:text-white"
                aria-label="Notificaciones y recordatorios"
              >
                <Bell className="h-4 w-4" />
                {dueReminders.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {dueReminders.length}
                  </span>
                )}
              </button>

              {/* Notification Bell Popover */}
              {bellOpen && (
                <div className="absolute top-12 right-0 z-40 w-80 rounded-2xl border border-slate-800 bg-[#121826] p-4 shadow-2xl">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-white">
                      Avisos pendientes ({dueReminders.length})
                    </h3>
                    <Link
                      href="/reminders"
                      className="text-[11px] font-medium text-emerald-400 hover:underline"
                    >
                      Ver todos →
                    </Link>
                  </div>

                  {dueReminders.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      No tienes recordatorios pendientes en este momento.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {dueReminders.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">
                              {r.title}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {formatDateTime(r.remindAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAckReminder(r.id)}
                            className="shrink-0 rounded-lg bg-emerald-500/15 p-1.5 text-emerald-300 hover:bg-emerald-500/25"
                            title="Marcar visto"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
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

          <main className="flex-1 p-5 pb-24 md:p-8">{children}</main>
        </div>

        {/* Global Floating Buttons: Finly IA + Quick Add (+) */}
        {showFloatingAdd && (
          <div className="fixed right-5 bottom-5 z-40 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={openAiAssistant}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/50 bg-gradient-to-br from-emerald-500 to-cyan-500 text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:scale-105 active:scale-95"
              title="Finly IA — Habla o escribe tus gastos y consultas"
              aria-label="Abrir Finly IA"
            >
              <Sparkles className="h-5 w-5 stroke-[2.2]" />
            </button>
            <button
              type="button"
              onClick={openQuickTransaction}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-xl shadow-amber-500/25 transition hover:scale-105 hover:bg-amber-300 active:scale-95"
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

        {/* Preferences Modal */}
        {settingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">
                  Ajustes de tu cuenta
                </h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSavePreferences} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Nombre visible
                  </label>
                  <input
                    type="text"
                    value={prefName}
                    onChange={(e) => setPrefName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Moneda principal
                    </label>
                    <select
                      value={prefCurrency}
                      onChange={(e) =>
                        setPrefCurrency(e.target.value as Currency)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      <option value="BOB">Bolivianos (Bs)</option>
                      <option value="USD">Dólares (USD)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Zona horaria
                    </label>
                    <input
                      type="text"
                      disabled
                      value={getBrowserTimeZone()}
                      className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-400"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <input
                    type="checkbox"
                    checked={prefResale}
                    onChange={(e) => setPrefResale(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-500"
                  />
                  <div>
                    <span className="block text-sm font-medium text-white">
                      Activar módulo de Inventario y Ventas
                    </span>
                    <span className="block text-xs text-slate-400">
                      Desactívalo si solo deseas usar finanzas personales y
                      metas.
                    </span>
                  </div>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingPrefs}
                    className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {savingPrefs ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </UserProfileContext.Provider>
  );
}
