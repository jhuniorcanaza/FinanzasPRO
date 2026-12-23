"use client";

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";
import type { TransactionsAnalyticsResponse } from "@/types/finance";
import { CategoryIcon } from "./CategoryIcon";

interface ExpenseChartsPanelProps {
  analytics: TransactionsAnalyticsResponse | null;
  privacyMode?: boolean;
}

export function ExpenseChartsPanel({
  analytics,
  privacyMode = false,
}: ExpenseChartsPanelProps) {
  if (!analytics) return null;

  const { byCategory, byAccount, currency } = analytics;
  const activeAccountsWithFlow = byAccount.filter(
    (a) => a.expense > 0 || a.income > 0,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Where does my money go? */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              ¿En qué se te va el dinero?
            </h2>
            <p className="text-xs text-slate-400">
              Distribución de tus gastos personales por categoría.
            </p>
          </div>
          <span className="text-xs font-semibold text-rose-400">
            {formatMoney(analytics.totals.expense, currency, privacyMode)}
          </span>
        </div>

        {byCategory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
            No registraste gastos en este período.
          </div>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-5">
            <div className="h-44 sm:col-span-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byCategory}
                    dataKey="total"
                    nameKey="name"
                    innerRadius={42}
                    outerRadius={70}
                    paddingAngle={2}
                  >
                    {byCategory.map((entry, idx) => (
                      <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      borderRadius: "12px",
                      fontSize: "12px",
                      color: "var(--chart-tooltip-text)",
                      boxShadow: "0 10px 25px -8px rgba(15,23,42,0.18)",
                    }}
                    itemStyle={{ color: "var(--chart-tooltip-text)" }}
                    formatter={(val) =>
                      formatMoney(Number(val), currency, privacyMode)
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2.5 sm:col-span-3">
              {byCategory.slice(0, 6).map((cat) => (
                <div key={cat.categoryId ?? cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                      <span style={{ color: cat.color }}>
                        <CategoryIcon icon={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      {cat.name}
                    </span>
                    <span className="font-semibold text-white">
                      {formatMoney(cat.total, currency, privacyMode)}{" "}
                      <span className="font-normal text-slate-400">
                        ({cat.percentage}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, cat.percentage)}%`,
                        backgroundColor: cat.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Spend & Income per Bank/Account */}
      <section className="rounded-2xl border border-slate-800 bg-[#121826] p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-white">
            Ingresos y gastos por cuenta / banco
          </h2>
          <p className="text-xs text-slate-400">
            Cuánto gastas y cuánto entra en cada banco o en efectivo.
          </p>
        </div>

        {activeAccountsWithFlow.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
            Registra un gasto o ingreso para comparar tus bancos y efectivo.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeAccountsWithFlow} barGap={6}>
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={45}
                    tickFormatter={(v) =>
                      privacyMode ? "•••" : Number(v).toLocaleString("es-BO")
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--chart-tooltip-bg)",
                      borderColor: "var(--chart-tooltip-border)",
                      borderRadius: "12px",
                      fontSize: "12px",
                      color: "var(--chart-tooltip-text)",
                      boxShadow: "0 10px 25px -8px rgba(15,23,42,0.18)",
                    }}
                    itemStyle={{ color: "var(--chart-tooltip-text)" }}
                    formatter={(val) =>
                      formatMoney(Number(val), currency, privacyMode)
                    }
                  />
                  <Bar
                    dataKey="income"
                    name="Ingresos"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="expense"
                    name="Gastos"
                    fill="#f43f5e"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {activeAccountsWithFlow.map((acc) => (
                <div
                  key={acc.accountId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-1.5 font-medium text-white">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: acc.color }}
                    />
                    {acc.name}
                  </span>
                  <span className="flex items-center gap-2 font-semibold tabular-nums">
                    {acc.income > 0 && (
                      <span className="text-emerald-400">
                        +{formatMoney(acc.income, currency, privacyMode)}
                      </span>
                    )}
                    {acc.expense > 0 && (
                      <span className="text-rose-400">
                        -{formatMoney(acc.expense, currency, privacyMode)}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
