"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flame,
  HandCoins,
  Lightbulb,
  Package,
  Receipt,
  Scale,
  ShieldCheck,
  Target,
  Tags,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";
import type {
  AccountsResponse,
  CategoryItem,
  Currency,
  DebtsResponse,
  GoalsOverviewResponse,
  ResaleResponse,
  TransactionsAnalyticsResponse,
} from "@/types/finance";

interface FinancialRadarSectionProps {
  currency: Currency;
  privacyMode: boolean;
  resaleEnabled: boolean;
  accountsData: AccountsResponse | null;
  analytics: TransactionsAnalyticsResponse | null;
  categories: CategoryItem[];
  goalsData: GoalsOverviewResponse | null;
  debtsData: DebtsResponse | null;
  resaleData: ResaleResponse | null;
}

interface DiagnosticItem {
  id: string;
  severity: "danger" | "warning" | "info" | "good";
  title: string;
  detail: string;
  href: string;
  cta: string;
}

export function FinancialRadarSection({
  currency,
  privacyMode,
  resaleEnabled,
  accountsData,
  analytics,
  categories,
  goalsData,
  debtsData,
  resaleData,
}: FinancialRadarSectionProps) {
  const accountsBalance = accountsData?.summary.totalsByCurrency[currency] ?? 0;
  const capitalInStock = resaleEnabled
    ? (resaleData?.summary.capitalInStock ?? 0)
    : 0;
  const savedInGoals = goalsData?.dailyBudget.totalSavedInGoals ?? 0;
  const receivableOpen = debtsData?.summary.totalReceivableOpen ?? 0;
  const payableOpen = debtsData?.summary.totalPayableOpen ?? 0;

  const netWorth = Number(
    (
      accountsBalance +
      capitalInStock +
      savedInGoals +
      receivableOpen -
      payableOpen
    ).toFixed(2),
  );

  const recurring = goalsData?.recurringExpenses ?? [];
  const activeBills = recurring.filter((r) => r.isActive);
  const overdueBills = activeBills.filter((r) => r.billStatus === "OVERDUE");
  const dueSoonBills = activeBills.filter((r) => r.billStatus === "DUE_SOON");
  const pendingBillsTotal = goalsData?.dailyBudget.fixedExpensesRemaining ?? 0;

  const activeGoals = (goalsData?.goals ?? []).filter(
    (g) => g.status === "ACTIVE",
  );
  const totalGoalTarget = goalsData?.dailyBudget.totalTargetInActiveGoals ?? 0;
  const goalProgressPct =
    totalGoalTarget > 0
      ? Math.min(100, Math.round((savedInGoals / totalGoalTarget) * 100))
      : 0;

  const budgetedCats = categories.filter(
    (c) =>
      c.type === "EXPENSE" &&
      c.monthlyBudget !== null &&
      c.monthlyBudget > 0 &&
      c.budgetCurrency === currency,
  );
  const exceededCats = budgetedCats.filter(
    (c) => c.budgetStatus === "EXCEEDED",
  );
  const warningCats = budgetedCats.filter((c) => c.budgetStatus === "WARNING");

  const { diagnostics, score } = useMemo(() => {
    const items: DiagnosticItem[] = [];
    let health = 100;

    const monthlyIncome = analytics?.totals.income ?? 0;
    const monthlyExpense = analytics?.totals.expense ?? 0;
    const dailyLimit = goalsData?.dailyBudget.dailySpendingLimit ?? 0;
    const spentToday = goalsData?.dailyBudget.spentToday ?? 0;
    const dailyStatus = goalsData?.dailyBudget.status;
    const dailyUsageRatio = dailyLimit > 0 ? spentToday / dailyLimit : 0;

    // 1. Deficit check
    if (monthlyExpense > monthlyIncome && monthlyExpense > 0) {
      const diff = Number((monthlyExpense - monthlyIncome).toFixed(2));
      health -= 20;
      items.push({
        id: "deficit",
        severity: "danger",
        title: "Estás gastando más de lo que ingresó este mes",
        detail: `Tus gastos personales superan tus ingresos por ${formatMoney(diff, currency, privacyMode)}. Revisa tus categorías principales.`,
        href: "/transactions",
        cta: "Ver movimientos",
      });
    }

    // 2. Overdue debts (both payable and receivable!) — -15 pts (#12)
    const overdueDebts = (debtsData?.items ?? []).filter(
      (d) => d.status === "OPEN" && d.isOverdue,
    );
    if (overdueDebts.length > 0) {
      health -= 15;
      const sample = overdueDebts[0];
      items.push({
        id: "debts-overdue",
        severity: "danger",
        title: `${overdueDebts.length} ${overdueDebts.length === 1 ? "deuda vencida" : "deudas vencidas"}`,
        detail:
          overdueDebts.length === 1
            ? `${sample.personName} (${sample.type === "RECEIVABLE" ? "me debe" : "le debo"} ${formatMoney(sample.remainingAmount, sample.currency, privacyMode)}) venció hace ${sample.overdueDays ?? 1} ${(sample.overdueDays ?? 1) === 1 ? "día" : "días"}.`
            : `Tienes ${overdueDebts.length} registros vencidos (incluyendo ${sample.personName}). Regularízalos en Deudas.`,
        href: "/debts",
        cta: "Gestionar deudas",
      });
    }

    // 3. Active goal at 0% with <= 7 days remaining (or overdue) — -15 pts (#12)
    const urgentZeroGoals = activeGoals.filter(
      (g) =>
        !g.isPurchased &&
        g.currentAmount <= 0 &&
        (g.isOverdue || g.daysRemaining <= 7),
    );
    if (urgentZeroGoals.length > 0) {
      health -= 15;
      const g = urgentZeroGoals[0];
      items.push({
        id: "urgent-zero-goal",
        severity: "warning",
        title: `Objetivo "${g.name}" sigue en 0%`,
        detail: g.isOverdue
          ? `Tu fecha meta ya venció sin aportes registrados. Ajusta la fecha o haz tu primer aporte.`
          : `Faltan solo ${g.daysRemaining} ${g.daysRemaining === 1 ? "día" : "días"} y aún necesitas ${formatMoney(g.remainingAmount, g.currency, privacyMode)}.`,
        href: "/goals",
        cta: "Revisar meta",
      });
    }

    // 4. Category budgets exceeded / warning / none configured (-10 pts if 0 budgets!) (#12)
    if (exceededCats.length > 0) {
      health -= Math.min(20, exceededCats.length * 10);
      const names = exceededCats
        .slice(0, 2)
        .map((c) => `${c.name} (${Math.round(c.budgetUsagePercent ?? 0)}%)`)
        .join(", ");
      items.push({
        id: "budget-exceeded",
        severity: "danger",
        title: `${exceededCats.length} ${exceededCats.length === 1 ? "presupuesto excedido" : "presupuestos excedidos"}`,
        detail: `Superaste tu tope mensual en: ${names}.`,
        href: "/categories",
        cta: "Ajustar topes",
      });
    } else if (warningCats.length > 0) {
      health -= 10;
      const names = warningCats
        .slice(0, 2)
        .map((c) => `${c.name} (${Math.round(c.budgetUsagePercent ?? 0)}%)`)
        .join(", ");
      items.push({
        id: "budget-warning",
        severity: "warning",
        title: "Presupuestos cerca del límite (+80%)",
        detail: `Cuidado este mes con: ${names}.`,
        href: "/categories",
        cta: "Revisar topes",
      });
    } else if (budgetedCats.length === 0) {
      health -= 10;
      items.push({
        id: "no-budgets",
        severity: "info",
        title: "Aún no definiste presupuestos mensuales",
        detail:
          "Fija topes en tus categorías principales (ej. Comida o Pasajes) para recibir alertas automáticas al 80% y 100%.",
        href: "/categories",
        cta: "Definir topes",
      });
    }

    // 5. Overdue / due-soon recurring bills
    if (overdueBills.length > 0) {
      health -= Math.min(20, overdueBills.length * 10);
      const names = overdueBills
        .slice(0, 2)
        .map((b) => b.name)
        .join(", ");
      items.push({
        id: "bills-overdue",
        severity: "danger",
        title: `${overdueBills.length} ${overdueBills.length === 1 ? "servicio atrasado" : "servicios atrasados"}`,
        detail: `Tienes facturas vencidas pendientes (${names}). Registra o concilia el pago para ponerte al día.`,
        href: "/bills",
        cta: "Ir a pagar",
      });
    } else if (dueSoonBills.length > 0) {
      health -= 5;
      items.push({
        id: "bills-soon",
        severity: "warning",
        title: `${dueSoonBills.length} ${dueSoonBills.length === 1 ? "servicio vence pronto" : "servicios vencen pronto"}`,
        detail: `Aparta dinero para: ${dueSoonBills
          .slice(0, 2)
          .map((b) => b.name)
          .join(", ")}.`,
        href: "/bills",
        cta: "Ver servicios",
      });
    }

    // 6. Daily spending limit exceeded (RED) or > 90% consumed (-10 pts) (#12)
    if (dailyStatus === "RED") {
      health -= 15;
      items.push({
        id: "daily-limit-red",
        severity: "danger",
        title: "Superaste tu límite de gasto seguro de hoy",
        detail: `Gastaste ${formatMoney(spentToday, currency, privacyMode)} hoy frente a tu tope de ${formatMoney(dailyLimit, currency, privacyMode)}.`,
        href: "/goals",
        cta: "Ver plan diario",
      });
    } else if (dailyUsageRatio >= 0.9 && spentToday > 0) {
      health -= 10;
      items.push({
        id: "daily-limit-90",
        severity: "warning",
        title: `Consumiste el ${Math.round(dailyUsageRatio * 100)}% de tu límite diario`,
        detail: `Llevas ${formatMoney(spentToday, currency, privacyMode)} de ${formatMoney(dailyLimit, currency, privacyMode)} hoy. Evita gastos extra por el resto del día.`,
        href: "/goals",
        cta: "Ver límite",
      });
    }

    // 7. Open payable debts (if not already covered solely by overdue)
    if (payableOpen > 0) {
      if (accountsBalance > 0 && payableOpen > accountsBalance * 0.5) {
        health -= 12;
      } else {
        health -= 5;
      }
      items.push({
        id: "payable-debts",
        severity: payableOpen > accountsBalance ? "danger" : "warning",
        title: `Tienes ${formatMoney(payableOpen, currency, privacyMode)} por pagar en deudas`,
        detail:
          receivableOpen > 0
            ? `También te deben ${formatMoney(receivableOpen, currency, privacyMode)} — cobrar a tiempo equilibrará tu caja.`
            : "Programa abonos parciales desde Deudas y Préstamos para salir rápido.",
        href: "/debts",
        cta: "Ver deudas",
      });
    }

    const topCategory = analytics?.byCategory?.[0];
    if (topCategory && topCategory.total > 0 && topCategory.percentage >= 25) {
      const save20 = Number((topCategory.total * 0.2).toFixed(2));
      items.push({
        id: "top-leak",
        severity: "info",
        title: `Tu mayor gasto es "${topCategory.name}" (${topCategory.percentage}%)`,
        detail: `Llevas ${formatMoney(topCategory.total, currency, privacyMode)} este mes. Reducirlo un 20% te liberaría +${formatMoney(save20, currency, privacyMode)}/mes.`,
        href: "/categories",
        cta: "Definir tope",
      });
    }

    if (receivableOpen > 0 && payableOpen === 0 && overdueDebts.length === 0) {
      items.push({
        id: "receivable-debts",
        severity: "info",
        title: `Tienes ${formatMoney(receivableOpen, currency, privacyMode)} por cobrar`,
        detail:
          "Cuando te paguen, registra el cobro en Deudas para que entre directo a tu banco o efectivo.",
        href: "/debts",
        cta: "Cobrar",
      });
    }

    if (items.length === 0) {
      items.push({
        id: "all-good",
        severity: "good",
        title: "¡Excelente salud financiera este mes!",
        detail:
          "Tus cuentas, presupuestos, servicios, metas y deudas están bajo control. Sigue registrando cada movimiento para mantener este ritmo.",
        href: "/goals",
        cta: "Ver objetivos",
      });
    }

    const severityRank: Record<DiagnosticItem["severity"], number> = {
      danger: 0,
      warning: 1,
      info: 2,
      good: 3,
    };
    items.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    return {
      diagnostics: items.slice(0, 5),
      score: Math.max(10, Math.min(100, health)),
    };
  }, [
    activeGoals,
    analytics,
    accountsBalance,
    budgetedCats.length,
    currency,
    debtsData,
    dueSoonBills,
    exceededCats,
    goalsData,
    overdueBills,
    payableOpen,
    privacyMode,
    receivableOpen,
    warningCats,
  ]);

  const patrimonyChartData = useMemo(() => {
    const rows = [
      { name: "Cuentas", value: accountsBalance, color: "#10b981" },
      ...(resaleEnabled
        ? [{ name: "Inventario", value: capitalInStock, color: "#f59e0b" }]
        : []),
      { name: "Objetivos", value: savedInGoals, color: "#3b82f6" },
      { name: "Me deben", value: receivableOpen, color: "#06b6d4" },
      { name: "Yo debo", value: payableOpen, color: "#f43f5e" },
    ];
    return rows;
  }, [
    accountsBalance,
    capitalInStock,
    payableOpen,
    receivableOpen,
    resaleEnabled,
    savedInGoals,
  ]);

  const hasChartNumbers = patrimonyChartData.some((d) => d.value > 0);

  const scoreTone =
    score >= 80
      ? {
          badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
          label: "Saludable",
        }
      : score >= 55
        ? {
            badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
            label: "Atención",
          }
        : {
            badge: "bg-rose-500/15 text-rose-300 border-rose-500/35",
            label: "En alerta",
          };

  return (
    <div className="space-y-6">
      {/* Row 1: Cross-Module Diagnostics + Net Worth Integral Chart */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Diagnostic Card: "¿En qué mejorar este mes?" */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#121826] p-5 lg:col-span-6">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    Diagnóstico financiero
                  </h2>
                  <p className="text-xs text-slate-400">
                    Resumen automático de en qué vas bien y en qué estás fallando.
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${scoreTone.badge}`}
              >
                {score}/100 · {scoreTone.label}
              </span>
            </div>

            <div className="space-y-2.5">
              {diagnostics.map((d) => {
                const styles =
                  d.severity === "danger"
                    ? "border-rose-500/35 bg-rose-500/10"
                    : d.severity === "warning"
                      ? "border-amber-500/35 bg-amber-500/10"
                      : d.severity === "good"
                        ? "border-emerald-500/35 bg-emerald-500/10"
                        : "border-slate-800 bg-slate-950/60";
                const Icon =
                  d.severity === "danger"
                    ? Flame
                    : d.severity === "warning"
                      ? AlertTriangle
                      : d.severity === "good"
                        ? CheckCircle2
                        : Lightbulb;
                const iconColor =
                  d.severity === "danger"
                    ? "text-rose-400"
                    : d.severity === "warning"
                      ? "text-amber-400"
                      : d.severity === "good"
                        ? "text-emerald-400"
                        : "text-sky-400";

                return (
                  <div
                    key={d.id}
                    className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${styles}`}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">
                          {d.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                          {d.detail}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={d.href}
                      className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white sm:self-center"
                    >
                      {d.cta}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Integral Net Worth Bar Chart across ALL modules */}
        <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-sky-400" />
              <div>
                <h2 className="text-base font-bold text-white">
                  Patrimonio neto integral
                </h2>
                <p className="text-xs text-slate-400">
                  Cuentas + {resaleEnabled ? "Inventario + " : ""}Objetivos + Me
                  deben − Yo debo
                </p>
              </div>
            </div>
            <div className="text-right">
              <p
                className={`text-xl font-extrabold tabular-nums ${
                  netWorth >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {formatMoney(netWorth, currency, privacyMode)}
              </p>
              <p className="text-[11px] text-slate-400">Balance global real</p>
            </div>
          </div>

          {!hasChartNumbers ? (
            <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
              Agrega saldo en cuentas, inventario, metas o deudas para ver tu
              distribución patrimonial.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={patrimonyChartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.16)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      privacyMode ? "•••" : Number(v).toLocaleString("es-BO")
                    }
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(148,163,184,0.08)" }}
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      color: "var(--chart-tooltip-text)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                    formatter={(value) => [
                      formatMoney(Number(value ?? 0), currency, privacyMode),
                      "Monto",
                    ]}
                  />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={44}>
                    {patrimonyChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: 4-Module Executive Pulse Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Servicios y Fijos */}
        <Link
          href="/bills"
          className="group rounded-xl border border-slate-800 bg-[#121826] p-4 transition hover:border-amber-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Receipt className="h-4 w-4 text-amber-400" />
              Servicios y Fijos
            </span>
            {overdueBills.length > 0 ? (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                {overdueBills.length} vencido{overdueBills.length > 1 ? "s" : ""}
              </span>
            ) : dueSoonBills.length > 0 ? (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                {dueSoonBills.length} próximo{dueSoonBills.length > 1 ? "s" : ""}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                Al día
              </span>
            )}
          </div>
          <p className="mt-2 text-lg font-bold text-white tabular-nums">
            {formatMoney(pendingBillsTotal, currency, privacyMode)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Pendiente en {activeBills.length}{" "}
            {activeBills.length === 1 ? "servicio activo" : "servicios activos"}
          </p>
        </Link>

        {/* Objetivos */}
        <Link
          href="/goals"
          className="group rounded-xl border border-slate-800 bg-[#121826] p-4 transition hover:border-sky-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <Target className="h-4 w-4 text-sky-400" />
              Objetivos
            </span>
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
              {goalProgressPct}%
            </span>
          </div>
          <p className="mt-2 text-lg font-bold text-white tabular-nums">
            {formatMoney(savedInGoals, currency, privacyMode)}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {activeGoals.length > 0
              ? `${activeGoals.length} ${activeGoals.length === 1 ? "meta activa" : "metas activas"} · Meta: ${formatMoney(totalGoalTarget, currency, privacyMode)}`
              : "Crea tu primera meta de ahorro"}
          </p>
        </Link>

        {/* Deudas y Préstamos */}
        <Link
          href="/debts"
          className="group rounded-xl border border-slate-800 bg-[#121826] p-4 transition hover:border-emerald-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <HandCoins className="h-4 w-4 text-cyan-400" />
              Deudas y Préstamos
            </span>
            <span className="text-[11px] font-semibold text-slate-400">
              {debtsData?.summary.openCount ?? 0}{" "}
              {(debtsData?.summary.openCount ?? 0) === 1
                ? "abierta"
                : "abiertas"}
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div>
              <p className="text-[10px] text-slate-400">Me deben</p>
              <p className="text-sm font-bold text-emerald-400 tabular-nums">
                {receivableOpen > 0 ? "+" : ""}
                {formatMoney(receivableOpen, currency, privacyMode)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-slate-400">Yo debo</p>
              <p className="text-sm font-bold text-rose-400 tabular-nums">
                {payableOpen > 0 ? "-" : ""}
                {formatMoney(payableOpen, currency, privacyMode)}
              </p>
            </div>
          </div>
        </Link>

        {/* Inventario o Presupuestos */}
        {resaleEnabled ? (
          <Link
            href="/resale"
            className="group rounded-xl border border-slate-800 bg-[#121826] p-4 transition hover:border-amber-500/50"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                <Package className="h-4 w-4 text-amber-400" />
                Inventario y Ventas
              </span>
              <span className="text-[11px] font-semibold text-amber-300">
                {resaleData?.summary.activeItemsCount ?? 0} en stock
              </span>
            </div>
            <p className="mt-2 text-lg font-bold text-white tabular-nums">
              {formatMoney(capitalInStock, currency, privacyMode)}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-400">
              Ganancia mes: +
              {formatMoney(
                resaleData?.summary.profitThisMonth ?? 0,
                currency,
                privacyMode,
              )}
            </p>
          </Link>
        ) : (
          <Link
            href="/categories"
            className="group rounded-xl border border-slate-800 bg-[#121826] p-4 transition hover:border-emerald-500/50"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                <Tags className="h-4 w-4 text-emerald-400" />
                Presupuestos
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {budgetedCats.length}{" "}
                {budgetedCats.length === 1 ? "activo" : "activos"}
              </span>
            </div>
            <p className="mt-2 text-lg font-bold text-white">
              {exceededCats.length > 0
                ? `${exceededCats.length} excedido${exceededCats.length > 1 ? "s" : ""}`
                : "Bajo control"}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Define topes mensuales por categoría
            </p>
          </Link>
        )}
      </section>
    </div>
  );
}
