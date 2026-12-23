"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Ban,
  CheckCircle2,
  Crown,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  UserCheck,
  Users,
} from "lucide-react";
import { useUserProfile } from "@/components/UserProfileContext";
import { UserAvatar } from "@/components/profile/UserAvatar";
import { apiFetch } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import type {
  AdminOverviewResponse,
  AdminUserItem,
  SubscriptionPlan,
  UserRole,
} from "@/types/finance";

export default function AdminPage() {
  const {
    profile,
    loading: profileLoading,
    privacyMode,
    refreshProfile,
  } = useUserProfile();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<"ALL" | SubscriptionPlan>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "SUSPENDED"
  >("ALL");
  const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
  const [proMonthlyPrice, setProMonthlyPrice] = useState("35");

  const [busyId, setBusyId] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 4500);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (profile?.role !== "ADMIN") {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("plan", planFilter);
      params.set("status", statusFilter);
      params.set("role", roleFilter);
      if (search.trim()) params.set("search", search.trim());

      const [ov, list] = await Promise.all([
        apiFetch<AdminOverviewResponse>("/admin/overview"),
        apiFetch<AdminUserItem[]>(`/admin/users?${params.toString()}`),
      ]);
      setOverview(ov);
      setUsers(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo cargar el panel de administración.",
      );
    } finally {
      setLoading(false);
    }
  }, [profile?.role, planFilter, statusFilter, roleFilter, search]);

  useEffect(() => {
    if (profileLoading) return;
    loadAdminData();
  }, [profileLoading, loadAdminData]);

  async function updateUser(
    target: AdminUserItem,
    patch: {
      plan?: SubscriptionPlan;
      role?: UserRole;
      isActive?: boolean;
      resaleModuleEnabled?: boolean;
    },
    successMessage: string,
  ) {
    setBusyId(target.id);
    setError(null);
    try {
      await apiFetch(`/admin/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      showToast(successMessage);
      await loadAdminData();
      if (target.id === profile?.id) {
        await refreshProfile();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar el usuario.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (profileLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
        Verificando permisos de administrador...
      </div>
    );
  }

  if (profile?.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-white">Acceso restringido</h1>
        <p className="mt-2 text-sm text-slate-400">
          Esta sección es exclusiva para administradores de la plataforma.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Volver a mi resumen
        </Link>
      </div>
    );
  }

  const numericPrice = Number(proMonthlyPrice);
  const estimatedMrr =
    (overview?.users.pro ?? 0) *
    (Number.isFinite(numericPrice) && numericPrice >= 0 ? numericPrice : 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Panel Administrador SaaS
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Gestiona tus usuarios registrados, activa planes PRO, controla
            accesos y monitorea el crecimiento de la plataforma.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAdminData()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Actualizar datos
        </button>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Usuarios Totales</span>
            <Users className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {overview?.users.total ?? 0}
          </p>
          <p className="mt-1 text-xs text-emerald-400">
            +{overview?.users.newLast7Days ?? 0} últimos 7 días
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-amber-300">
            <span>Clientes Plan PRO</span>
            <Crown className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {overview?.users.pro ?? 0}{" "}
            <span className="text-xs font-normal text-slate-400">
              ({overview?.users.conversionRatePercent ?? 0}%)
            </span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] text-slate-400">
            <span>MRR est.</span>
            <span className="font-bold whitespace-nowrap text-emerald-400">
              {formatMoney(estimatedMrr, "BOB", privacyMode)}/mes
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span>a</span>
              <input
                type="number"
                min="0"
                value={proMonthlyPrice}
                onChange={(e) => setProMonthlyPrice(e.target.value)}
                className="w-12 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-white outline-none"
                title="Precio mensual de referencia en Bs"
              />
              <span>Bs</span>
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Estado de Cuentas</span>
            <UserCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {overview?.users.active ?? 0}{" "}
            <span className="text-sm font-normal text-slate-400">
              {(overview?.users.active ?? 0) === 1 ? "activa" : "activas"}
            </span>
          </p>
          <p className="mt-1 text-xs text-rose-400">
            {overview?.users.suspended ?? 0}{" "}
            {(overview?.users.suspended ?? 0) === 1
              ? "suspendida"
              : "suspendidas"}{" "}
            · {overview?.users.admins ?? 0}{" "}
            {(overview?.users.admins ?? 0) === 1 ? "admin" : "admins"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121826] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Actividad Global</span>
            <Activity className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-white">
            {overview?.platformUsage.transactions ?? 0}{" "}
            <span className="text-xs font-normal text-slate-400">
              {(overview?.platformUsage.transactions ?? 0) === 1
                ? "mov."
                : "movs."}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {overview?.platformUsage.accounts ?? 0}{" "}
            {(overview?.platformUsage.accounts ?? 0) === 1
              ? "cuenta"
              : "cuentas"}{" "}
            · {overview?.platformUsage.inventoryItems ?? 0} inv. ·{" "}
            {overview?.platformUsage.goals ?? 0}{" "}
            {(overview?.platformUsage.goals ?? 0) === 1 ? "meta" : "metas"}
          </p>
        </div>
      </section>

      {/* Users Management */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Gestión de usuarios ({users.length})
            </h2>
            <p className="text-xs text-slate-400">
              Por privacidad solo ves métricas de actividad; los saldos y gastos
              de cada usuario son privados.
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o correo..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pr-3 pl-9 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>

          <select
            value={planFilter}
            onChange={(e) =>
              setPlanFilter(e.target.value as "ALL" | SubscriptionPlan)
            }
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="ALL">Todos los planes</option>
            <option value="PRO">Solo Plan PRO</option>
            <option value="FREE">Solo Plan FREE</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as "ALL" | "ACTIVE" | "SUSPENDED",
              )
            }
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVE">Activos</option>
            <option value="SUSPENDED">Suspendidos</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as "ALL" | UserRole)}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="ALL">Todos los roles</option>
            <option value="USER">Solo Usuarios</option>
            <option value="ADMIN">Solo Administradores</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" />
            Cargando usuarios...
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
            No se encontraron usuarios con los filtros actuales.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {users.map((u) => {
              const isSelf = u.id === profile?.id;
              const isBusy = busyId === u.id;
              const label = u.nickname || u.fullName || u.email.split("@")[0];

              return (
                <div
                  key={u.id}
                  className={`flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between ${
                    !u.isActive ? "opacity-65" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      avatarUrl={u.avatarUrl}
                      name={label}
                      size="md"
                    />

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-white">
                          {label}
                        </p>
                        {u.nickname && u.fullName && u.nickname !== u.fullName && (
                          <span className="truncate text-[11px] text-slate-400">
                            ({u.fullName})
                          </span>
                        )}
                        {isSelf && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                            Tú
                          </span>
                        )}
                        {u.role === "ADMIN" && (
                          <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300">
                            ADMIN
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            u.plan === "PRO"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {u.plan}
                        </span>
                        {!u.isActive && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                            Suspendida
                          </span>
                        )}
                      </div>

                      <p className="truncate text-xs text-slate-400">
                        {u.email} · Registro: {formatDateTime(u.createdAt)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {u.stats.accounts}{" "}
                        {u.stats.accounts === 1 ? "cuenta" : "cuentas"} ·{" "}
                        {u.stats.transactions}{" "}
                        {u.stats.transactions === 1
                          ? "movimiento"
                          : "movimientos"}{" "}
                        · {u.stats.inventoryItems} inv. · {u.stats.goals}{" "}
                        {u.stats.goals === 1 ? "meta" : "metas"}
                      </p>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        updateUser(
                          u,
                          { plan: u.plan === "PRO" ? "FREE" : "PRO" },
                          u.plan === "PRO"
                            ? `${label} cambiado a plan FREE.`
                            : `¡Plan PRO activado para ${label}!`,
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        u.plan === "PRO"
                          ? "border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                          : "bg-amber-400 text-slate-950 hover:bg-amber-300"
                      }`}
                    >
                      <Crown className="h-3.5 w-3.5" />
                      {u.plan === "PRO" ? "Pasar a FREE" : "Activar PRO"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        updateUser(
                          u,
                          { resaleModuleEnabled: !u.resaleModuleEnabled },
                          u.resaleModuleEnabled
                            ? `Módulo Inventario desactivado para ${label}.`
                            : `Módulo Inventario activado para ${label}.`,
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                        u.resaleModuleEnabled
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-slate-800 bg-slate-950 text-slate-400"
                      }`}
                      title="Activar/desactivar módulo Inventario"
                    >
                      <Package className="h-3.5 w-3.5" />
                      {u.resaleModuleEnabled ? "Inv. ON" : "Inv. OFF"}
                    </button>

                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateUser(
                              u,
                              { role: u.role === "ADMIN" ? "USER" : "ADMIN" },
                              u.role === "ADMIN"
                                ? `${label} ahora es usuario normal.`
                                : `${label} promovido a ADMIN.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-violet-500/50 hover:text-violet-300 disabled:opacity-50"
                        >
                          <Shield className="h-3.5 w-3.5" />
                          {u.role === "ADMIN" ? "Quitar Admin" : "Hacer Admin"}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateUser(
                              u,
                              { isActive: !u.isActive },
                              u.isActive
                                ? `Cuenta de ${label} suspendida de inmediato.`
                                : `Cuenta de ${label} reactivada.`,
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                            u.isActive
                              ? "border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                              : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                          }`}
                        >
                          {u.isActive ? (
                            <>
                              <Ban className="h-3.5 w-3.5" />
                              Suspender
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              Reactivar
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
