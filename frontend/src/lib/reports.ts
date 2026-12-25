import type ExcelJS from "exceljs";
import type {
  AccountItem,
  Currency,
  DebtItem,
  GoalItem,
  RecurringExpenseItem,
  ReminderItem,
  ResaleItem,
  ResaleSummary,
  TransactionItem,
  TransactionsAnalyticsResponse,
} from "@/types/finance";
import { ACCOUNT_TYPE_LABELS, formatDateTime, formatMoney } from "./format";

export interface FullReportPayload {
  userName: string;
  userEmail: string;
  periodLabel: string;
  periodSlug: string;
  currency: Currency;
  generatedAt: Date;
  accounts: AccountItem[];
  transactions: TransactionItem[];
  analytics: TransactionsAnalyticsResponse | null;
  resaleItems: ResaleItem[];
  resaleSummary: ResaleSummary | null;
  goals: GoalItem[];
  recurringExpenses?: RecurringExpenseItem[];
  debts: DebtItem[];
  reminders?: ReminderItem[];
  sections: {
    accounts: boolean;
    transactions: boolean;
    inventory: boolean;
    goals: boolean;
    bills?: boolean;
    debts: boolean;
    reminders?: boolean;
  };
}

export interface TransactionsExcelMeta {
  periodLabel?: string;
  filterSummary?: string;
  userName?: string;
}

const TX_TYPE_LABELS: Record<string, string> = {
  INCOME: "Ingreso",
  EXPENSE: "Gasto",
  TRANSFER: "Traspaso",
  RESALE_PURCHASE: "Compra (Negocio)",
  RESALE_EXTRA_COST: "Costo Extra Negocio",
  RESALE_SALE: "Venta (Negocio)",
  GOAL_CONTRIBUTION: "Aporte Meta",
  GOAL_WITHDRAWAL: "Retiro Meta",
  ADJUSTMENT: "Ajuste de Saldo",
};

const SCOPE_LABELS: Record<string, string> = {
  PERSONAL: "Personal",
  RESALE: "Compra y Venta",
  TRANSFER: "Traspaso",
  ADJUSTMENT: "Ajuste de saldo",
};

const RESALE_STATUS_LABELS: Record<string, string> = {
  IN_STOCK: "En stock",
  IN_REPAIR: "En reparación",
  RESERVED: "Reservado",
  SOLD: "Vendido",
};

const GOAL_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "En curso",
  COMPLETED: "Completado",
  PAUSED: "Pausado",
  CANCELLED: "Cancelado",
};

const BILL_STATUS_LABELS: Record<string, string> = {
  PAID_AHEAD: "Al día",
  UPCOMING: "Pendiente",
  DUE_SOON: "Por vencer",
  OVERDUE: "Vencido",
};

const REMINDER_REPEAT_LABELS: Record<string, string> = {
  ONCE: "Una sola vez",
  DAILY: "Todos los días",
  WEEKLY: "Cada semana",
  MONTHLY: "Cada mes",
};

const CURRENCY_SHORT: Record<string, string> = {
  BOB: "Bs",
  USD: "USD",
};

const NUM_FMT_MONEY = "#,##0.00";
const NUM_FMT_SIGNED = "+#,##0.00;-#,##0.00;0.00";
const NUM_FMT_PERCENT = "0.0%";

const BORDER_LIGHT: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

const BORDER_TOTAL: Partial<ExcelJS.Borders> = {
  top: { style: "medium", color: { argb: "FF0F172A" } },
  bottom: { style: "double", color: { argb: "FF0F172A" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

function todaySlug(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-BO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function formatTimeOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-BO", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function resolveCategoryLabel(tx: TransactionItem): string {
  if (tx.category?.name) return tx.category.name;
  switch (tx.type) {
    case "TRANSFER":
      return "Traspaso entre cuentas";
    case "RESALE_PURCHASE":
      return "Compra de inventario";
    case "RESALE_SALE":
      return "Venta de inventario";
    case "RESALE_EXTRA_COST":
      return "Costo extra inventario";
    case "GOAL_CONTRIBUTION":
      return "Objetivo de ahorro";
    default:
      return "Sin categoría";
  }
}

function resolveAccountLabel(tx: TransactionItem): string {
  if (tx.type === "TRANSFER" && tx.destinationAccount?.name) {
    return `${tx.account.name} → ${tx.destinationAccount.name}`;
  }
  return tx.account.name;
}

function classifyTxFlow(tx: TransactionItem): {
  inflow: number | null;
  outflow: number | null;
  net: number;
  tone: "in" | "out" | "transfer";
} {
  if (tx.type === "TRANSFER") {
    return { inflow: null, outflow: null, net: 0, tone: "transfer" };
  }
  const isOut =
    tx.type === "EXPENSE" ||
    tx.type === "RESALE_PURCHASE" ||
    tx.type === "RESALE_EXTRA_COST" ||
    tx.type === "GOAL_CONTRIBUTION";
  if (isOut) {
    return {
      inflow: null,
      outflow: Math.abs(tx.amount),
      net: -Math.abs(tx.amount),
      tone: "out",
    };
  }
  return {
    inflow: Math.abs(tx.amount),
    outflow: null,
    net: Math.abs(tx.amount),
    tone: "in",
  };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch("/finly-logo.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(new Error("logo read error"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function colIndexToLetter(col: number): string {
  let n = col;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

// ============================================================================
// 1. EXECUTIVE A4 PDF REPORT (jsPDF + jspdf-autotable)
// ============================================================================

export async function exportExecutivePdfReport(
  data: FullReportPayload,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const cur = data.currency;
  const activeAccounts = data.accounts.filter(
    (a) => !a.isArchived && a.currency === cur,
  );
  const totalBalance = activeAccounts.reduce(
    (sum, a) => sum + a.currentBalance,
    0,
  );
  const incomeTotal = data.analytics?.totals.income ?? 0;
  const expenseTotal = data.analytics?.totals.expense ?? 0;
  const netBalance = incomeTotal - expenseTotal;
  const invProfit = data.resaleSummary?.profitThisMonth ?? 0;

  // Top Branded Header Banner
  doc.setFillColor(11, 15, 23); // #0b0f17
  doc.rect(0, 0, pageWidth, 34, "F");
  doc.setFillColor(5, 150, 105); // Emerald accent bar
  doc.rect(0, 34, pageWidth, 1.5, "F");

  const logoDataUrl = await loadLogoDataUrl();
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "PNG", margin, 7, 18, 18);
    } catch {}
  }

  const textStartX = logoDataUrl ? margin + 22 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("Finly", textStartX, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text("Reporte Financiero Ejecutivo", textStartX, 21.5);
  doc.setFontSize(8.5);
  doc.text(
    `Titular: ${data.userName} (${data.userEmail})`,
    textStartX,
    27,
  );

  // Right metadata in banner
  doc.setTextColor(52, 211, 153);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(
    `Período: ${data.periodLabel}`,
    pageWidth - margin,
    14,
    { align: "right" },
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Moneda: ${cur === "BOB" ? "Bolivianos (Bs)" : "Dólares (USD)"}`,
    pageWidth - margin,
    20,
    { align: "right" },
  );
  doc.text(
    `Generado: ${formatDateTime(data.generatedAt.toISOString())}`,
    pageWidth - margin,
    26,
    { align: "right" },
  );

  let cursorY = 42;

  // 4 Executive KPI Cards
  const kpiGap = 3.5;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 20;
  const kpis = [
    {
      label: "BALANCE EN CUENTAS",
      value: formatMoney(totalBalance, cur),
      color: [15, 23, 42] as [number, number, number],
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: "INGRESOS PERÍODO",
      value: `+${formatMoney(incomeTotal, cur)}`,
      color: [5, 150, 105] as [number, number, number],
      accent: [16, 185, 129] as [number, number, number],
    },
    {
      label: "GASTOS PERSONALES",
      value: `-${formatMoney(expenseTotal, cur)}`,
      color: [225, 29, 72] as [number, number, number],
      accent: [244, 63, 94] as [number, number, number],
    },
    data.sections.inventory && data.resaleSummary
      ? {
          label: "GANANCIA INVENTARIO (MES)",
          value: `${invProfit >= 0 ? "+" : ""}${formatMoney(invProfit, cur)}`,
          color: [2, 132, 199] as [number, number, number],
          accent: [14, 165, 233] as [number, number, number],
        }
      : {
          label: "BALANCE NETO",
          value: `${netBalance >= 0 ? "+" : ""}${formatMoney(netBalance, cur)}`,
          color:
            netBalance >= 0
              ? ([5, 150, 105] as [number, number, number])
              : ([225, 29, 72] as [number, number, number]),
          accent: [100, 116, 139] as [number, number, number],
        },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, kpiW, kpiH, 2.5, 2.5, "FD");
    doc.setFillColor(...kpi.accent);
    doc.rect(x, cursorY, 1.4, kpiH, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 4, cursorY + 6.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.value, x + 4, cursorY + 14.5);
  });

  cursorY += kpiH + 8;

  let sectionIndex = 0;
  const addSectionTitle = (title: string) => {
    sectionIndex += 1;
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sectionIndex}. ${title}`, margin, cursorY);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, cursorY + 1.8, pageWidth - margin, cursorY + 1.8);
    cursorY += 5;
  };

  const getLastTableY = () =>
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? cursorY;

  // SECTION: ACCOUNTS
  if (data.sections.accounts && data.accounts.length > 0) {
    addSectionTitle("Cuentas y Bancos Activos");
    const nonArchived = data.accounts.filter((a) => !a.isArchived);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Cuenta / Banco", "Tipo", "Ámbito", "Moneda", "Saldo Actual"]],
      body: nonArchived.map((a) => [
        a.name,
        ACCOUNT_TYPE_LABELS[a.type] || a.type,
        a.isBusinessCapital ? "Capital de Negocio" : "Personal",
        CURRENCY_SHORT[a.currency] || a.currency,
        formatMoney(a.currentBalance, a.currency),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [5, 150, 105],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        3: { halign: "center" },
        4: { halign: "right", fontStyle: "bold" },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION 2: CATEGORY BREAKDOWN
  if (
    data.sections.transactions &&
    data.analytics &&
    data.analytics.byCategory.length > 0
  ) {
    addSectionTitle("Distribución de Gastos por Categoría");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Categoría", "Movimientos", "% del Total", "Monto Gastado"]],
      body: data.analytics.byCategory.map((c) => [
        c.name,
        String(c.count),
        `${c.percentage}%`,
        formatMoney(c.total, cur),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: "center" },
        2: { halign: "right" },
        3: { halign: "right", fontStyle: "bold", textColor: [225, 29, 72] },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION 3: INVENTORY & LOTS
  if (data.sections.inventory && data.resaleItems.length > 0) {
    addSectionTitle("Inventario, Lotes y Ganancias");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [
        [
          "Producto",
          "Stock",
          "Costo c/u",
          "Cap. Stock",
          "Vendido",
          "Ganancia",
          "ROI",
        ],
      ],
      body: data.resaleItems.map((it) => [
        it.name,
        `${it.remainingQuantity}/${it.quantity}`,
        formatMoney(it.unitCost, it.currency),
        formatMoney(it.remainingCapitalInStock, it.currency),
        it.salePrice !== null ? formatMoney(it.salePrice, it.currency) : "—",
        it.netProfit !== null
          ? `${it.netProfit >= 0 ? "+" : ""}${formatMoney(it.netProfit, it.currency)}`
          : "—",
        it.roiPercent !== null ? `${it.roiPercent}%` : "—",
      ]),
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [2, 132, 199],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: "center" },
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right", fontStyle: "bold", textColor: [5, 150, 105] },
        6: { halign: "right" },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION 4: GOALS
  if (data.sections.goals && data.goals.length > 0) {
    addSectionTitle("Objetivos de Ahorro");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Objetivo", "Ahorrado", "Meta", "Avance", "Cuota Diaria", "Falta"]],
      body: data.goals.map((g) => [
        g.isPurchased || g.purchasedAt ? `${g.name} (Comprada)` : g.name,
        formatMoney(
          g.isPurchased || g.purchasedAt
            ? (g.spentAmount ?? g.targetAmount)
            : g.currentAmount,
          g.currency,
        ),
        formatMoney(g.targetAmount, g.currency),
        `${g.progressPercent}%`,
        formatMoney(g.requiredPerDay, g.currency),
        formatMoney(g.remainingAmount, g.currency),
      ]),
      styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [124, 58, 237],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: "right" },
        2: { halign: "right" },
        3: { halign: "right", fontStyle: "bold" },
        4: { halign: "right" },
        5: { halign: "right" },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION: RECURRING BILLS & FIXED SERVICES
  const billsList = data.recurringExpenses ?? [];
  if (data.sections.bills && billsList.length > 0) {
    addSectionTitle("Servicios y Pagos Mensuales");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [
        [
          "Servicio",
          "Modalidad",
          "Próx. Vencimiento",
          "Estado",
          "Monto Mes",
          "Pendiente Est.",
        ],
      ],
      body: billsList.map((b) => [
        b.name,
        b.billingType === "VARIABLE" ? "Variable" : "Fija",
        formatDateOnly(b.nextDueDate),
        !b.isActive
          ? "Pausado"
          : BILL_STATUS_LABELS[b.billStatus] || b.billStatus,
        `${b.billingType === "VARIABLE" ? "~" : ""}${formatMoney(b.amount, b.currency)}`,
        b.isActive && b.isPendingThisMonth
          ? formatMoney(b.estimatedDueTotal, b.currency)
          : formatMoney(0, b.currency),
      ]),
      styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [245, 158, 11],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: "center" },
        4: { halign: "right" },
        5: { halign: "right", fontStyle: "bold" },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION: DEBTS
  if (data.sections.debts && data.debts.length > 0) {
    addSectionTitle("Control de Deudas (Me deben / Debo)");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Persona", "Tipo", "Total", "Pagado", "Pendiente", "Estado"]],
      body: data.debts.map((d) => [
        d.personName,
        d.type === "RECEIVABLE" ? "Me deben" : "Yo debo",
        formatMoney(d.totalAmount, d.currency),
        formatMoney(d.paidAmount, d.currency),
        formatMoney(d.remainingAmount, d.currency),
        d.status === "PAID"
          ? "Saldada"
          : d.isOverdue
            ? `Vencida (${d.overdueDays ?? 1}d)`
            : "Pendiente",
      ]),
      styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [217, 119, 6],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right", fontStyle: "bold" },
      },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION: REMINDERS
  const remindersList = data.reminders ?? [];
  if (data.sections.reminders && remindersList.length > 0) {
    addSectionTitle("Recordatorios Programados");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Recordatorio", "Frecuencia", "Próximo Aviso", "Estado", "Nota"]],
      body: remindersList.map((r) => [
        r.title,
        REMINDER_REPEAT_LABELS[r.repeat] || r.repeat,
        formatDateTime(r.remindAt),
        !r.isEnabled ? "Desactivado" : r.isDue ? "Pendiente ahora" : "Activo",
        r.notes?.trim() || "—",
      ]),
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [14, 165, 233],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION 6: DETAILED TRANSACTIONS
  if (data.sections.transactions && data.transactions.length > 0) {
    addSectionTitle(
      `Detalle de Movimientos (${Math.min(data.transactions.length, 150)} registros)`,
    );
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Fecha", "Tipo", "Descripción", "Categoría", "Cuenta", "Monto"]],
      body: data.transactions.slice(0, 150).map((tx) => {
        const flow = classifyTxFlow(tx);
        const prefix =
          flow.tone === "transfer" ? "↔ " : flow.tone === "out" ? "-" : "+";
        return [
          `${formatDateOnly(tx.date)} ${formatTimeOnly(tx.date)}`,
          TX_TYPE_LABELS[tx.type] || tx.type,
          tx.description,
          resolveCategoryLabel(tx),
          resolveAccountLabel(tx),
          `${prefix}${formatMoney(tx.amount, tx.currency)}`,
        ];
      }),
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 27 },
        5: { halign: "right", fontStyle: "bold" },
      },
    });
  }

  // Branded footer on EVERY page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Finly · finly.lynnks.com.bo · Desarrollado por Jhunior Sonco",
      margin,
      pageHeight - 7,
    );
    doc.text(
      `Página ${p} de ${totalPages}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: "right" },
    );
  }

  doc.save(`finly-reporte-${data.periodSlug}-${todaySlug(data.generatedAt)}.pdf`);
}

// ============================================================================
// 2. EXECUTIVE EXCEL ENGINE HELPERS (ExcelJS)
// ============================================================================

type ColAlign = "left" | "center" | "right";

interface ColumnSpec {
  header: string;
  align: ColAlign;
  minWidth: number;
  maxWidth: number;
  wrap?: boolean;
}

function configurePrintLandscape(ws: ExcelJS.Worksheet) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
}

function addSheetBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string,
  accentArgb = "FF059669",
): number {
  const lastCol = colIndexToLetter(colCount);

  // Row 1: Brand Title
  ws.mergeCells(`A1:${lastCol}1`);
  const titleRow = ws.getRow(1);
  titleRow.height = 30;
  const titleCell = ws.getCell("A1");
  titleCell.value = `FINLY  ·  ${title.toUpperCase()}`;
  titleCell.font = {
    name: "Calibri",
    bold: true,
    size: 13,
    color: { argb: "FFFFFFFF" },
  };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(1, c).border = {
      bottom: { style: "medium", color: { argb: accentArgb } },
    };
  }

  // Row 2: Subtitle metadata strip
  ws.mergeCells(`A2:${lastCol}2`);
  const subRow = ws.getRow(2);
  subRow.height = 20;
  const subCell = ws.getCell("A2");
  subCell.value = subtitle;
  subCell.font = {
    name: "Calibri",
    size: 9.5,
    color: { argb: "FF475569" },
  };
  subCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };

  // Row 3: Clean spacer
  ws.getRow(3).height = 8;

  return 4; // Next row is table header
}

function writeTableHeader(
  ws: ExcelJS.Worksheet,
  rowIndex: number,
  specs: ColumnSpec[],
  bgArgb: string,
  enableAutoFilter = true,
  freezePane = true,
) {
  const row = ws.getRow(rowIndex);
  row.height = 26;
  specs.forEach((spec, i) => {
    const cell = row.getCell(i + 1);
    cell.value = spec.header;
    cell.font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: "FFFFFFFF" },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: bgArgb },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: spec.align,
      wrapText: false,
    };
    cell.border = {
      top: { style: "thin", color: { argb: bgArgb } },
      bottom: { style: "medium", color: { argb: "FF0F172A" } },
      left: { style: "thin", color: { argb: "33FFFFFF" } },
      right: { style: "thin", color: { argb: "33FFFFFF" } },
    };
  });

  if (freezePane) {
    ws.views = [{ state: "frozen", ySplit: rowIndex, showGridLines: true }];
  }
  if (enableAutoFilter) {
    ws.autoFilter = {
      from: { row: rowIndex, column: 1 },
      to: { row: rowIndex, column: specs.length },
    };
  }
}

function styleDataRow(
  row: ExcelJS.Row,
  dataIndex: number,
  specs: ColumnSpec[],
) {
  const isOdd = dataIndex % 2 === 1;
  let maxWrappedLines = 1;

  specs.forEach((spec, i) => {
    const cell = row.getCell(i + 1);
    cell.font = {
      name: "Calibri",
      size: 10,
      color: { argb: "FF1E293B" },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: isOdd ? "FFF8FAFC" : "FFFFFFFF" },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: spec.align,
      wrapText: Boolean(spec.wrap),
    };
    cell.border = BORDER_LIGHT;

    if (spec.wrap && typeof cell.value === "string" && cell.value.length > spec.maxWidth - 4) {
      const estimatedLines = Math.ceil(
        cell.value.length / Math.max(16, spec.maxWidth - 4),
      );
      if (estimatedLines > maxWrappedLines) {
        maxWrappedLines = estimatedLines;
      }
    }
  });

  row.height = Math.max(22, maxWrappedLines * 15 + 8);
}

function styleTotalRow(
  row: ExcelJS.Row,
  specs: ColumnSpec[],
  bgArgb = "FFECFDF5",
  textArgb = "FF0F172A",
) {
  row.height = 25;
  specs.forEach((spec, i) => {
    const cell = row.getCell(i + 1);
    cell.font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: textArgb },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: bgArgb },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: spec.align,
    };
    cell.border = BORDER_TOTAL;
  });
}

function autoFitColumns(
  ws: ExcelJS.Worksheet,
  specs: ColumnSpec[],
  firstTableRow: number,
  lastTableRow: number,
) {
  specs.forEach((spec, idx) => {
    const colNumber = idx + 1;
    let longest = spec.header.length + 3; // space for AutoFilter dropdown arrow

    for (let r = firstTableRow; r <= lastTableRow; r++) {
      const cell = ws.getRow(r).getCell(colNumber);
      const raw = cell.value;
      if (raw === null || raw === undefined || raw === "") continue;

      let displayLen = 0;
      if (typeof raw === "number") {
        // Estimate formatted length e.g. "+1,234,567.89"
        displayLen = raw.toLocaleString("es-BO", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).length + 3;
      } else if (typeof raw === "object" && "formula" in raw) {
        displayLen = 14;
      } else {
        const text = String(raw);
        const lines = text.split(/\r?\n/);
        displayLen = Math.max(...lines.map((l) => l.length));
      }

      if (displayLen > longest) {
        longest = displayLen;
      }
    }

    const padded = longest + (spec.align === "right" ? 4 : 4);
    ws.getColumn(colNumber).width = Math.min(
      spec.maxWidth,
      Math.max(spec.minWidth, padded),
    );
  });
}

function addCreditFooter(ws: ExcelJS.Worksheet, colCount: number) {
  ws.addRow([]);
  const footerIdx = ws.rowCount + 1;
  const lastCol = colIndexToLetter(colCount);
  ws.mergeCells(`A${footerIdx}:${lastCol}${footerIdx}`);
  const row = ws.getRow(footerIdx);
  row.height = 18;
  const cell = ws.getCell(`A${footerIdx}`);
  cell.value =
    "Generado por Finly (finly.lynnks.com.bo)  ·  Desarrollado por Jhunior Sonco";
  cell.font = {
    name: "Calibri",
    italic: true,
    size: 8.5,
    color: { argb: "FF64748B" },
  };
  cell.alignment = { vertical: "middle", horizontal: "left" };
}

// ============================================================================
// 3. SHARED SHEET BUILDERS (MOVIMIENTOS, RESUMEN, INVENTARIO, OBJETIVOS, DEUDAS)
// ============================================================================

const TX_SPECS: ColumnSpec[] = [
  { header: "Fecha", align: "center", minWidth: 13, maxWidth: 15 },
  { header: "Hora", align: "center", minWidth: 9, maxWidth: 11 },
  { header: "Tipo", align: "center", minWidth: 18, maxWidth: 22 },
  { header: "Módulo", align: "center", minWidth: 13, maxWidth: 16 },
  { header: "Descripción", align: "left", minWidth: 28, maxWidth: 44, wrap: true },
  { header: "Categoría", align: "left", minWidth: 18, maxWidth: 26 },
  { header: "Cuenta / Banco", align: "left", minWidth: 17, maxWidth: 28 },
  { header: "Entrada (+)", align: "right", minWidth: 14, maxWidth: 18 },
  { header: "Salida (-)", align: "right", minWidth: 14, maxWidth: 18 },
  { header: "Flujo Neto", align: "right", minWidth: 15, maxWidth: 19 },
  { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
  { header: "Notas", align: "left", minWidth: 18, maxWidth: 36, wrap: true },
];

function buildTransactionsSheet(
  wb: ExcelJS.Workbook,
  items: TransactionItem[],
  subtitle: string,
) {
  const ws = wb.addWorksheet("Movimientos");
  configurePrintLandscape(ws);

  const headerRowIdx = addSheetBanner(
    ws,
    TX_SPECS.length,
    "Reporte de Movimientos",
    subtitle,
    "FF059669",
  );
  writeTableHeader(ws, headerRowIdx, TX_SPECS, "FF059669", true, true);

  const firstDataRow = headerRowIdx + 1;

  items.forEach((tx, idx) => {
    const flow = classifyTxFlow(tx);
    const curLabel = CURRENCY_SHORT[tx.currency] || tx.currency;

    const row = ws.addRow([
      formatDateOnly(tx.date),
      formatTimeOnly(tx.date),
      TX_TYPE_LABELS[tx.type] || tx.type,
      SCOPE_LABELS[tx.scope] || tx.scope,
      tx.description,
      resolveCategoryLabel(tx),
      resolveAccountLabel(tx),
      flow.inflow ?? "",
      flow.outflow ?? "",
      flow.net,
      curLabel,
      tx.notes?.trim()
        ? `${tx.notes.trim()}${tx.receiptUrl ? " · [Comprobante]" : ""}`
        : tx.receiptUrl
          ? "[Comprobante adjunto]"
          : "—",
    ]);

    styleDataRow(row, idx, TX_SPECS);

    // Subtle semantic badge on Tipo cell (col 3)
    const typeCell = row.getCell(3);
    if (flow.tone === "in") {
      typeCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFECFDF5" },
      };
      typeCell.font = {
        name: "Calibri",
        bold: true,
        size: 9.5,
        color: { argb: "FF047857" },
      };
    } else if (flow.tone === "out") {
      typeCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFF1F2" },
      };
      typeCell.font = {
        name: "Calibri",
        bold: true,
        size: 9.5,
        color: { argb: "FFBE123C" },
      };
    } else {
      typeCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF0F9FF" },
      };
      typeCell.font = {
        name: "Calibri",
        bold: true,
        size: 9.5,
        color: { argb: "FF0369A1" },
      };
    }

    // Numeric styles on Entrada (8), Salida (9), Flujo Neto (10)
    if (flow.inflow !== null) {
      const c = row.getCell(8);
      c.numFmt = NUM_FMT_MONEY;
      c.font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FF059669" },
      };
    }
    if (flow.outflow !== null) {
      const c = row.getCell(9);
      c.numFmt = NUM_FMT_MONEY;
      c.font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FFE11D48" },
      };
    }
    const netCell = row.getCell(10);
    netCell.numFmt = NUM_FMT_SIGNED;
    netCell.font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: {
        argb:
          flow.net > 0
            ? "FF059669"
            : flow.net < 0
              ? "FFE11D48"
              : "FF64748B",
      },
    };
  });

  const lastDataRow = ws.rowCount;
  let lastTableRow = lastDataRow;

  // Live Excel formula Totals row(s), currency-safe!
  if (items.length > 0) {
    const distinctCurrencies = Array.from(
      new Set(items.map((t) => CURRENCY_SHORT[t.currency] || t.currency)),
    );

    if (distinctCurrencies.length === 1) {
      const curLabel = distinctCurrencies[0];
      const totalRow = ws.addRow([
        "TOTAL",
        "",
        `${items.length} mov.`,
        "",
        "Resumen total del período (fórmulas automáticas)",
        "",
        "",
        { formula: `SUM(H${firstDataRow}:H${lastDataRow})` },
        { formula: `SUM(I${firstDataRow}:I${lastDataRow})` },
        { formula: `SUM(J${firstDataRow}:J${lastDataRow})` },
        curLabel,
        "",
      ]);
      styleTotalRow(totalRow, TX_SPECS, "FFECFDF5", "FF0F172A");
      totalRow.getCell(8).numFmt = NUM_FMT_MONEY;
      totalRow.getCell(8).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FF047857" },
      };
      totalRow.getCell(9).numFmt = NUM_FMT_MONEY;
      totalRow.getCell(9).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FFBE123C" },
      };
      totalRow.getCell(10).numFmt = NUM_FMT_SIGNED;
      lastTableRow = totalRow.number;
    } else {
      for (const curLabel of distinctCurrencies) {
        const countCur = items.filter(
          (t) => (CURRENCY_SHORT[t.currency] || t.currency) === curLabel,
        ).length;
        const totalRow = ws.addRow([
          `TOTAL ${curLabel}`,
          "",
          `${countCur} mov.`,
          "",
          `Subtotal automático en ${curLabel}`,
          "",
          "",
          {
            formula: `SUMIF(K${firstDataRow}:K${lastDataRow},"${curLabel}",H${firstDataRow}:H${lastDataRow})`,
          },
          {
            formula: `SUMIF(K${firstDataRow}:K${lastDataRow},"${curLabel}",I${firstDataRow}:I${lastDataRow})`,
          },
          {
            formula: `SUMIF(K${firstDataRow}:K${lastDataRow},"${curLabel}",J${firstDataRow}:J${lastDataRow})`,
          },
          curLabel,
          "",
        ]);
        styleTotalRow(totalRow, TX_SPECS, "FFECFDF5", "FF0F172A");
        totalRow.getCell(8).numFmt = NUM_FMT_MONEY;
        totalRow.getCell(8).font = {
          name: "Calibri",
          bold: true,
          size: 10,
          color: { argb: "FF047857" },
        };
        totalRow.getCell(9).numFmt = NUM_FMT_MONEY;
        totalRow.getCell(9).font = {
          name: "Calibri",
          bold: true,
          size: 10,
          color: { argb: "FFBE123C" },
        };
        totalRow.getCell(10).numFmt = NUM_FMT_SIGNED;
        lastTableRow = totalRow.number;
      }
    }
  }

  autoFitColumns(ws, TX_SPECS, headerRowIdx, lastTableRow);
  addCreditFooter(ws, TX_SPECS.length);
}

function buildTransactionsBreakdownSheet(
  wb: ExcelJS.Workbook,
  items: TransactionItem[],
  subtitle: string,
) {
  const ws = wb.addWorksheet("Resumen por Cuenta y Cat.");
  configurePrintLandscape(ws);

  const specs: ColumnSpec[] = [
    { header: "Cuenta / Categoría", align: "left", minWidth: 26, maxWidth: 36 },
    { header: "Detalle", align: "center", minWidth: 15, maxWidth: 20 },
    { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
    { header: "Movimientos", align: "center", minWidth: 14, maxWidth: 16 },
    { header: "Entradas (+)", align: "right", minWidth: 15, maxWidth: 18 },
    { header: "Salidas (-)", align: "right", minWidth: 15, maxWidth: 18 },
    { header: "Flujo Neto", align: "right", minWidth: 15, maxWidth: 19 },
  ];

  const startRow = addSheetBanner(
    ws,
    specs.length,
    "Resumen por Cuenta y Categoría",
    subtitle,
    "FF0F172A",
  );

  // Aggregate by Account + Currency
  const byAcc = new Map<
    string,
    {
      name: string;
      cur: string;
      count: number;
      inflow: number;
      outflow: number;
      net: number;
    }
  >();

  // Aggregate by Category + Scope + Currency
  const byCat = new Map<
    string,
    {
      name: string;
      scope: string;
      cur: string;
      count: number;
      inflow: number;
      outflow: number;
      net: number;
    }
  >();

  for (const tx of items) {
    const flow = classifyTxFlow(tx);
    const curLabel = CURRENCY_SHORT[tx.currency] || tx.currency;

    const accKey = `${tx.account.name}__${curLabel}`;
    const accEntry = byAcc.get(accKey) ?? {
      name: tx.account.name,
      cur: curLabel,
      count: 0,
      inflow: 0,
      outflow: 0,
      net: 0,
    };
    accEntry.count += 1;
    accEntry.inflow += flow.inflow ?? 0;
    accEntry.outflow += flow.outflow ?? 0;
    accEntry.net += flow.net;
    byAcc.set(accKey, accEntry);

    const catLabel = resolveCategoryLabel(tx);
    const scopeLabel = SCOPE_LABELS[tx.scope] || tx.scope;
    const catKey = `${catLabel}__${scopeLabel}__${curLabel}`;
    const catEntry = byCat.get(catKey) ?? {
      name: catLabel,
      scope: scopeLabel,
      cur: curLabel,
      count: 0,
      inflow: 0,
      outflow: 0,
      net: 0,
    };
    catEntry.count += 1;
    catEntry.inflow += flow.inflow ?? 0;
    catEntry.outflow += flow.outflow ?? 0;
    catEntry.net += flow.net;
    byCat.set(catKey, catEntry);
  }

  // Table 1: By Account
  writeTableHeader(
    ws,
    startRow,
    [
      { ...specs[0], header: "Cuenta / Banco" },
      { ...specs[1], header: "Tipo de Agrupación" },
      specs[2],
      specs[3],
      specs[4],
      specs[5],
      specs[6],
    ],
    "FF059669",
    false,
    true,
  );

  const accRows = Array.from(byAcc.values()).sort(
    (a, b) => b.outflow + b.inflow - (a.outflow + a.inflow),
  );
  accRows.forEach((a, idx) => {
    const r = ws.addRow([
      a.name,
      "Cuenta",
      a.cur,
      a.count,
      a.inflow,
      a.outflow,
      a.net,
    ]);
    styleDataRow(r, idx, specs);
    r.getCell(5).numFmt = NUM_FMT_MONEY;
    r.getCell(5).font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF059669" } };
    r.getCell(6).numFmt = NUM_FMT_MONEY;
    r.getCell(6).font = { name: "Calibri", bold: true, size: 10, color: { argb: "FFE11D48" } };
    r.getCell(7).numFmt = NUM_FMT_SIGNED;
    r.getCell(7).font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: a.net >= 0 ? "FF059669" : "FFE11D48" },
    };
  });

  // Spacer + Table 2: By Category
  ws.addRow([]);
  const catHeaderRow = ws.rowCount + 1;
  writeTableHeader(
    ws,
    catHeaderRow,
    [
      { ...specs[0], header: "Categoría" },
      { ...specs[1], header: "Módulo" },
      specs[2],
      specs[3],
      specs[4],
      specs[5],
      specs[6],
    ],
    "FF0F172A",
    false,
    false,
  );

  const catRows = Array.from(byCat.values()).sort(
    (a, b) => b.outflow + b.inflow - (a.outflow + a.inflow),
  );
  catRows.forEach((c, idx) => {
    const r = ws.addRow([
      c.name,
      c.scope,
      c.cur,
      c.count,
      c.inflow,
      c.outflow,
      c.net,
    ]);
    styleDataRow(r, idx, specs);
    r.getCell(5).numFmt = NUM_FMT_MONEY;
    r.getCell(5).font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF059669" } };
    r.getCell(6).numFmt = NUM_FMT_MONEY;
    r.getCell(6).font = { name: "Calibri", bold: true, size: 10, color: { argb: "FFE11D48" } };
    r.getCell(7).numFmt = NUM_FMT_SIGNED;
    r.getCell(7).font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: c.net >= 0 ? "FF059669" : "FFE11D48" },
    };
  });

  autoFitColumns(ws, specs, startRow, ws.rowCount);
  addCreditFooter(ws, specs.length);
}

const INV_SPECS: ColumnSpec[] = [
  { header: "Producto / Lote", align: "left", minWidth: 26, maxWidth: 38, wrap: true },
  { header: "Estado", align: "center", minWidth: 14, maxWidth: 16 },
  { header: "Cant.", align: "center", minWidth: 9, maxWidth: 11 },
  { header: "Vendidos", align: "center", minWidth: 11, maxWidth: 13 },
  { header: "En Stock", align: "center", minWidth: 11, maxWidth: 13 },
  { header: "Origen", align: "left", minWidth: 16, maxWidth: 24 },
  { header: "Fecha Compra", align: "center", minWidth: 14, maxWidth: 16 },
  { header: "Compra Total", align: "right", minWidth: 14, maxWidth: 17 },
  { header: "Costo c/u", align: "right", minWidth: 13, maxWidth: 16 },
  { header: "Costos Extra", align: "right", minWidth: 14, maxWidth: 16 },
  { header: "Capital Stock", align: "right", minWidth: 15, maxWidth: 18 },
  { header: "Vendido Total", align: "right", minWidth: 15, maxWidth: 18 },
  { header: "Ganancia Neta", align: "right", minWidth: 15, maxWidth: 18 },
  { header: "ROI %", align: "right", minWidth: 11, maxWidth: 13 },
  { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
];

const SALES_SPECS: ColumnSpec[] = [
  { header: "Producto", align: "left", minWidth: 26, maxWidth: 36, wrap: true },
  { header: "Fecha", align: "center", minWidth: 13, maxWidth: 15 },
  { header: "Hora", align: "center", minWidth: 9, maxWidth: 11 },
  { header: "Unidades", align: "center", minWidth: 11, maxWidth: 13 },
  { header: "Monto Venta", align: "right", minWidth: 14, maxWidth: 17 },
  { header: "Precio c/u", align: "right", minWidth: 13, maxWidth: 16 },
  { header: "Costo Asignado", align: "right", minWidth: 15, maxWidth: 18 },
  { header: "Costo Envío", align: "right", minWidth: 13, maxWidth: 16 },
  { header: "Ganancia Neta", align: "right", minWidth: 15, maxWidth: 18 },
  { header: "ROI %", align: "right", minWidth: 11, maxWidth: 13 },
  { header: "Cuenta Cobro", align: "left", minWidth: 16, maxWidth: 24 },
  { header: "Comprador", align: "left", minWidth: 16, maxWidth: 24 },
  { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
];

function buildInventorySheets(
  wb: ExcelJS.Workbook,
  items: ResaleItem[],
  subtitle: string,
  sheetName = "Compra y Venta",
) {
  const wsInv = wb.addWorksheet(sheetName);
  configurePrintLandscape(wsInv);

  const headerRowIdx = addSheetBanner(
    wsInv,
    INV_SPECS.length,
    "Inventario, Lotes y Rentabilidad",
    subtitle,
    "FF0284C7",
  );
  writeTableHeader(wsInv, headerRowIdx, INV_SPECS, "FF0284C7", true, true);

  const firstDataRow = headerRowIdx + 1;

  const partialSalesRows: Array<{
    product: string;
    date: string;
    time: string;
    qty: number;
    salePrice: number;
    unitSalePrice: number;
    allocatedCost: number;
    deliveryCost: number;
    netProfit: number;
    roi: number;
    account: string;
    buyer: string;
    cur: string;
  }> = [];

  items.forEach((it, idx) => {
    const curLabel = CURRENCY_SHORT[it.currency] || it.currency;
    const row = wsInv.addRow([
      it.name,
      RESALE_STATUS_LABELS[it.status] || it.status,
      it.quantity,
      it.soldQuantity,
      it.remainingQuantity,
      it.source?.trim() ? it.source.trim() : "—",
      formatDateOnly(it.purchaseDate),
      it.purchasePrice,
      it.unitCost,
      it.extraCostsTotal,
      it.remainingCapitalInStock,
      it.salePrice ?? "",
      it.netProfit ?? "",
      it.roiPercent !== null ? it.roiPercent / 100 : "",
      curLabel,
    ]);

    styleDataRow(row, idx, INV_SPECS);

    for (const colIdx of [8, 9, 10, 11, 12, 13]) {
      const c = row.getCell(colIdx);
      if (typeof c.value === "number") {
        c.numFmt = colIdx === 13 ? NUM_FMT_SIGNED : NUM_FMT_MONEY;
      }
    }
    if (typeof it.netProfit === "number") {
      row.getCell(13).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: it.netProfit >= 0 ? "FF059669" : "FFE11D48" },
      };
    }
    if (typeof row.getCell(14).value === "number") {
      row.getCell(14).numFmt = NUM_FMT_PERCENT;
      row.getCell(14).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FF0284C7" },
      };
    }

    for (const s of it.sales ?? []) {
      const accountLabel =
        s.paymentSplits && s.paymentSplits.length > 1
          ? s.paymentSplits
              .map((sp) => `${sp.accountName} (${sp.amount})`)
              .join(" + ")
          : s.saleAccount?.name ||
            (s.isTradeIn
              ? (s.cashPaidExtra ?? 0) > 0
                ? "Permuta (aumento propio)"
                : "Permuta mano a mano"
              : "—");

      const tradeSuffix =
        s.isTradeIn && (s.tradeInValue ?? 0) > 0
          ? ` [Permuta: ${s.tradeInItem?.name ?? "Equipo"} (${s.tradeInValue})]`
          : "";

      partialSalesRows.push({
        product: `${it.name}${tradeSuffix}`,
        date: formatDateOnly(s.saleDate),
        time: formatTimeOnly(s.saleDate),
        qty: s.quantity,
        salePrice: s.salePrice,
        unitSalePrice: s.unitSalePrice,
        allocatedCost: s.allocatedCost,
        deliveryCost: s.deliveryCost,
        netProfit: s.netProfit,
        roi: s.roiPercent / 100,
        account: accountLabel,
        buyer: s.buyerName?.trim() ? s.buyerName.trim() : "—",
        cur: CURRENCY_SHORT[s.currency] || s.currency,
      });
    }
  });

  const lastDataRow = wsInv.rowCount;
  let lastTableRow = lastDataRow;

  if (items.length > 0) {
    const curLabel = CURRENCY_SHORT[items[0].currency] || items[0].currency;
    const totalRow = wsInv.addRow([
      `TOTAL INVENTARIO (${items.length} lotes)`,
      "",
      { formula: `SUM(C${firstDataRow}:C${lastDataRow})` },
      { formula: `SUM(D${firstDataRow}:D${lastDataRow})` },
      { formula: `SUM(E${firstDataRow}:E${lastDataRow})` },
      "",
      "",
      { formula: `SUM(H${firstDataRow}:H${lastDataRow})` },
      "",
      { formula: `SUM(J${firstDataRow}:J${lastDataRow})` },
      { formula: `SUM(K${firstDataRow}:K${lastDataRow})` },
      { formula: `SUM(L${firstDataRow}:L${lastDataRow})` },
      { formula: `SUM(M${firstDataRow}:M${lastDataRow})` },
      "",
      curLabel,
    ]);
    styleTotalRow(totalRow, INV_SPECS, "FFF0F9FF", "FF0F172A");
    for (const colIdx of [8, 10, 11, 12]) {
      totalRow.getCell(colIdx).numFmt = NUM_FMT_MONEY;
    }
    totalRow.getCell(13).numFmt = NUM_FMT_SIGNED;
    totalRow.getCell(13).font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: "FF047857" },
    };
    lastTableRow = totalRow.number;
  }

  autoFitColumns(wsInv, INV_SPECS, headerRowIdx, lastTableRow);
  addCreditFooter(wsInv, INV_SPECS.length);

  // Second tab: Detailed partial sales if any exist
  if (partialSalesRows.length > 0) {
    const wsSales = wb.addWorksheet("Ventas Detalladas");
    configurePrintLandscape(wsSales);

    const salesHeaderRow = addSheetBanner(
      wsSales,
      SALES_SPECS.length,
      "Detalle de Ventas Realizadas",
      `${subtitle}  ·  ${partialSalesRows.length} ventas registradas`,
      "FF059669",
    );
    writeTableHeader(wsSales, salesHeaderRow, SALES_SPECS, "FF059669", true, true);

    const firstSaleRow = salesHeaderRow + 1;
    partialSalesRows.forEach((s, idx) => {
      const r = wsSales.addRow([
        s.product,
        s.date,
        s.time,
        s.qty,
        s.salePrice,
        s.unitSalePrice,
        s.allocatedCost,
        s.deliveryCost,
        s.netProfit,
        s.roi,
        s.account,
        s.buyer,
        s.cur,
      ]);
      styleDataRow(r, idx, SALES_SPECS);
      for (const colIdx of [5, 6, 7, 8]) {
        r.getCell(colIdx).numFmt = NUM_FMT_MONEY;
      }
      r.getCell(9).numFmt = NUM_FMT_SIGNED;
      r.getCell(9).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: s.netProfit >= 0 ? "FF059669" : "FFE11D48" },
      };
      r.getCell(10).numFmt = NUM_FMT_PERCENT;
    });

    const lastSaleRow = wsSales.rowCount;
    const totalSaleRow = wsSales.addRow([
      `TOTAL VENTAS (${partialSalesRows.length})`,
      "",
      "",
      { formula: `SUM(D${firstSaleRow}:D${lastSaleRow})` },
      { formula: `SUM(E${firstSaleRow}:E${lastSaleRow})` },
      "",
      { formula: `SUM(G${firstSaleRow}:G${lastSaleRow})` },
      { formula: `SUM(H${firstSaleRow}:H${lastSaleRow})` },
      { formula: `SUM(I${firstSaleRow}:I${lastSaleRow})` },
      "",
      "",
      "",
      partialSalesRows[0].cur,
    ]);
    styleTotalRow(totalSaleRow, SALES_SPECS, "FFECFDF5", "FF0F172A");
    for (const colIdx of [5, 7, 8]) {
      totalSaleRow.getCell(colIdx).numFmt = NUM_FMT_MONEY;
    }
    totalSaleRow.getCell(9).numFmt = NUM_FMT_SIGNED;
    totalSaleRow.getCell(9).font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: { argb: "FF047857" },
    };

    autoFitColumns(wsSales, SALES_SPECS, salesHeaderRow, totalSaleRow.number);
    addCreditFooter(wsSales, SALES_SPECS.length);
  }
}

// ============================================================================
// 4. FULL MULTI-SHEET EXECUTIVE EXCEL WORKBOOK
// ============================================================================

export async function exportFullExcelReport(
  data: FullReportPayload,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Finly — Jhunior Sonco";
  wb.created = data.generatedAt;

  const cur = data.currency;
  const curLabel = CURRENCY_SHORT[cur] || cur;
  const activeAccounts = data.accounts.filter((a) => !a.isArchived);
  const totalBalanceCur = activeAccounts
    .filter((a) => a.currency === cur)
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const generatedLabel = formatDateTime(data.generatedAt.toISOString());
  const baseSubtitle = `Titular: ${data.userName} (${data.userEmail})  ·  Período: ${data.periodLabel}  ·  Moneda: ${curLabel}  ·  Generado: ${generatedLabel}`;

  // SHEET 1: RESUMEN Y CUENTAS
  const wsSummary = wb.addWorksheet("Resumen y Cuentas");
  configurePrintLandscape(wsSummary);

  const summarySpecs: ColumnSpec[] = [
    { header: "Indicador / Cuenta", align: "left", minWidth: 30, maxWidth: 38 },
    { header: "Tipo", align: "left", minWidth: 20, maxWidth: 26 },
    { header: "Ámbito", align: "center", minWidth: 18, maxWidth: 22 },
    { header: "Moneda", align: "center", minWidth: 11, maxWidth: 13 },
    { header: "Monto / Saldo", align: "right", minWidth: 16, maxWidth: 20 },
  ];

  const kpiHeaderRow = addSheetBanner(
    wsSummary,
    summarySpecs.length,
    "Reporte Financiero Completo",
    baseSubtitle,
    "FF059669",
  );

  writeTableHeader(
    wsSummary,
    kpiHeaderRow,
    [
      { ...summarySpecs[0], header: "Indicador Clave" },
      { ...summarySpecs[1], header: "Categoría" },
      { ...summarySpecs[2], header: "Período" },
      summarySpecs[3],
      { ...summarySpecs[4], header: "Monto" },
    ],
    "FF0F172A",
    false,
    true,
  );

  const kpiRows: Array<[string, string, string, string, number]> = [
    ["Balance Total en Cuentas", "Liquidez", "Actual", curLabel, totalBalanceCur],
    [
      "Ingresos Personales",
      "Flujo Personal",
      data.periodLabel,
      curLabel,
      data.analytics?.totals.income ?? 0,
    ],
    [
      "Gastos Personales",
      "Flujo Personal",
      data.periodLabel,
      curLabel,
      data.analytics?.totals.expense ?? 0,
    ],
    [
      "Balance Neto Personal",
      "Flujo Personal",
      data.periodLabel,
      curLabel,
      (data.analytics?.totals.income ?? 0) -
        (data.analytics?.totals.expense ?? 0),
    ],
    ...(data.resaleSummary
      ? ([
          [
            "Capital en Stock (Inventario)",
            "Inventario",
            "Actual",
            curLabel,
            data.resaleSummary.capitalInStock,
          ],
          [
            "Ganancia Inventario (Mes)",
            "Inventario",
            "Este mes",
            curLabel,
            data.resaleSummary.profitThisMonth,
          ],
          [
            "Ganancia Inventario (Histórica)",
            "Inventario",
            "Histórico",
            curLabel,
            data.resaleSummary.profitAllTime,
          ],
        ] as Array<[string, string, string, string, number]>)
      : []),
  ];

  kpiRows.forEach((r, idx) => {
    const added = wsSummary.addRow(r);
    styleDataRow(added, idx, summarySpecs);
    const valCell = added.getCell(5);
    valCell.numFmt = NUM_FMT_MONEY;
    valCell.font = {
      name: "Calibri",
      bold: true,
      size: 10,
      color: {
        argb:
          r[0].includes("Gastos")
            ? "FFE11D48"
            : r[4] >= 0
              ? "FF047857"
              : "FFE11D48",
      },
    };
  });

  if (data.sections.accounts && activeAccounts.length > 0) {
    wsSummary.addRow([]);
    const accHeaderIdx = wsSummary.rowCount + 1;
    writeTableHeader(
      wsSummary,
      accHeaderIdx,
      [
        { ...summarySpecs[0], header: "Cuenta / Banco" },
        summarySpecs[1],
        summarySpecs[2],
        summarySpecs[3],
        { ...summarySpecs[4], header: "Saldo Actual" },
      ],
      "FF059669",
      false,
      false,
    );

    const firstAccRow = accHeaderIdx + 1;
    activeAccounts.forEach((acc, idx) => {
      const row = wsSummary.addRow([
        acc.name,
        ACCOUNT_TYPE_LABELS[acc.type] || acc.type,
        acc.isBusinessCapital ? "Capital de Negocio" : "Personal",
        CURRENCY_SHORT[acc.currency] || acc.currency,
        acc.currentBalance,
      ]);
      styleDataRow(row, idx, summarySpecs);
      row.getCell(5).numFmt = NUM_FMT_MONEY;
      row.getCell(5).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FF0F172A" },
      };
    });

    const lastAccRow = wsSummary.rowCount;
    const accCurrencies = Array.from(
      new Set(activeAccounts.map((a) => CURRENCY_SHORT[a.currency] || a.currency)),
    );
    for (const cLabel of accCurrencies) {
      const totRow = wsSummary.addRow([
        `TOTAL CUENTAS (${cLabel})`,
        "",
        "",
        cLabel,
        accCurrencies.length === 1
          ? { formula: `SUM(E${firstAccRow}:E${lastAccRow})` }
          : {
              formula: `SUMIF(D${firstAccRow}:D${lastAccRow},"${cLabel}",E${firstAccRow}:E${lastAccRow})`,
            },
      ]);
      styleTotalRow(totRow, summarySpecs, "FFECFDF5", "FF0F172A");
      totRow.getCell(5).numFmt = NUM_FMT_MONEY;
    }
  }

  autoFitColumns(wsSummary, summarySpecs, kpiHeaderRow, wsSummary.rowCount);
  addCreditFooter(wsSummary, summarySpecs.length);

  // SHEET 2: MOVIMIENTOS
  if (data.sections.transactions) {
    buildTransactionsSheet(
      wb,
      data.transactions,
      `${baseSubtitle}  ·  ${data.transactions.length} movimientos`,
    );
  }

  // SHEET 3 (+ 3b): INVENTARIO Y VENTAS (+ VENTAS DETALLADAS)
  if (data.sections.inventory && data.resaleItems.length > 0) {
    buildInventorySheets(wb, data.resaleItems, baseSubtitle, "Compra y Venta");
  }

  // SHEET 4: OBJETIVOS
  if (data.sections.goals && data.goals.length > 0) {
    const wsGoals = wb.addWorksheet("Objetivos");
    configurePrintLandscape(wsGoals);

    const goalSpecs: ColumnSpec[] = [
      { header: "Objetivo de Ahorro", align: "left", minWidth: 26, maxWidth: 36, wrap: true },
      { header: "Estado", align: "center", minWidth: 14, maxWidth: 16 },
      { header: "Ahorrado", align: "right", minWidth: 14, maxWidth: 18 },
      { header: "Meta Total", align: "right", minWidth: 14, maxWidth: 18 },
      { header: "Falta", align: "right", minWidth: 14, maxWidth: 18 },
      { header: "Avance %", align: "right", minWidth: 12, maxWidth: 14 },
      { header: "Cuota Diaria", align: "right", minWidth: 14, maxWidth: 17 },
      { header: "Cuota Mensual", align: "right", minWidth: 15, maxWidth: 18 },
      { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
    ];

    const headerIdx = addSheetBanner(
      wsGoals,
      goalSpecs.length,
      "Objetivos de Ahorro",
      baseSubtitle,
      "FF7C3AED",
    );
    writeTableHeader(wsGoals, headerIdx, goalSpecs, "FF7C3AED", true, true);

    const firstRow = headerIdx + 1;
    data.goals.forEach((g, idx) => {
      const row = wsGoals.addRow([
        g.name,
        g.isPurchased || g.purchasedAt
          ? "Lograda y comprada"
          : GOAL_STATUS_LABELS[g.status] || g.status,
        g.isPurchased || g.purchasedAt
          ? (g.spentAmount ?? g.targetAmount)
          : g.currentAmount,
        g.targetAmount,
        g.remainingAmount,
        g.progressPercent / 100,
        g.requiredPerDay,
        g.requiredPerMonth,
        CURRENCY_SHORT[g.currency] || g.currency,
      ]);
      styleDataRow(row, idx, goalSpecs);
      for (const colIdx of [3, 4, 5, 7, 8]) {
        row.getCell(colIdx).numFmt = NUM_FMT_MONEY;
      }
      row.getCell(6).numFmt = NUM_FMT_PERCENT;
      row.getCell(6).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: "FF7C3AED" },
      };
    });

    const lastRow = wsGoals.rowCount;
    const totRow = wsGoals.addRow([
      `TOTAL OBJETIVOS (${data.goals.length})`,
      "",
      { formula: `SUM(C${firstRow}:C${lastRow})` },
      { formula: `SUM(D${firstRow}:D${lastRow})` },
      { formula: `SUM(E${firstRow}:E${lastRow})` },
      "",
      { formula: `SUM(G${firstRow}:G${lastRow})` },
      { formula: `SUM(H${firstRow}:H${lastRow})` },
      curLabel,
    ]);
    styleTotalRow(totRow, goalSpecs, "FFF5F3FF", "FF0F172A");
    for (const colIdx of [3, 4, 5, 7, 8]) {
      totRow.getCell(colIdx).numFmt = NUM_FMT_MONEY;
    }

    autoFitColumns(wsGoals, goalSpecs, headerIdx, totRow.number);
    addCreditFooter(wsGoals, goalSpecs.length);
  }

  // SHEET 5: DEUDAS
  if (data.sections.debts && data.debts.length > 0) {
    const wsDebts = wb.addWorksheet("Deudas");
    configurePrintLandscape(wsDebts);

    const debtSpecs: ColumnSpec[] = [
      { header: "Persona / Entidad", align: "left", minWidth: 24, maxWidth: 34 },
      { header: "Tipo", align: "center", minWidth: 14, maxWidth: 16 },
      { header: "Estado", align: "center", minWidth: 13, maxWidth: 15 },
      { header: "Monto Total", align: "right", minWidth: 14, maxWidth: 18 },
      { header: "Pagado / Cobrado", align: "right", minWidth: 16, maxWidth: 19 },
      { header: "Saldo Pendiente", align: "right", minWidth: 16, maxWidth: 19 },
      { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
      { header: "Notas", align: "left", minWidth: 20, maxWidth: 36, wrap: true },
    ];

    const headerIdx = addSheetBanner(
      wsDebts,
      debtSpecs.length,
      "Control de Deudas (Me deben / Yo debo)",
      baseSubtitle,
      "FFD97706",
    );
    writeTableHeader(wsDebts, headerIdx, debtSpecs, "FFD97706", true, true);

    const firstRow = headerIdx + 1;
    data.debts.forEach((d, idx) => {
      const row = wsDebts.addRow([
        d.personName,
        d.type === "RECEIVABLE" ? "Me deben" : "Yo debo",
        d.status === "PAID" ? "Saldada" : "Pendiente",
        d.totalAmount,
        d.paidAmount,
        d.remainingAmount,
        CURRENCY_SHORT[d.currency] || d.currency,
        d.notes?.trim() ? d.notes.trim() : "—",
      ]);
      styleDataRow(row, idx, debtSpecs);
      for (const colIdx of [4, 5, 6]) {
        row.getCell(colIdx).numFmt = NUM_FMT_MONEY;
      }
      row.getCell(2).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: d.type === "RECEIVABLE" ? "FF059669" : "FFE11D48" },
      };
      row.getCell(6).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: { argb: d.remainingAmount > 0 ? "FFB45309" : "FF64748B" },
      };
    });

    const lastRow = wsDebts.rowCount;
    const totRow = wsDebts.addRow([
      `TOTAL DEUDAS (${data.debts.length})`,
      "",
      "",
      { formula: `SUM(D${firstRow}:D${lastRow})` },
      { formula: `SUM(E${firstRow}:E${lastRow})` },
      { formula: `SUM(F${firstRow}:F${lastRow})` },
      curLabel,
      "",
    ]);
    styleTotalRow(totRow, debtSpecs, "FFFFFBEB", "FF0F172A");
    for (const colIdx of [4, 5, 6]) {
      totRow.getCell(colIdx).numFmt = NUM_FMT_MONEY;
    }

    autoFitColumns(wsDebts, debtSpecs, headerIdx, totRow.number);
    addCreditFooter(wsDebts, debtSpecs.length);
  }

  // SHEET 6: SERVICIOS Y FIJOS
  const billsList = data.recurringExpenses ?? [];
  if (data.sections.bills && billsList.length > 0) {
    const wsBills = wb.addWorksheet("Servicios y Fijos");
    configurePrintLandscape(wsBills);

    const billSpecs: ColumnSpec[] = [
      { header: "Servicio / Pago", align: "left", minWidth: 24, maxWidth: 34, wrap: true },
      { header: "Modalidad", align: "center", minWidth: 14, maxWidth: 18 },
      { header: "Débito Auto.", align: "center", minWidth: 13, maxWidth: 15 },
      { header: "Próx. Vencimiento", align: "center", minWidth: 16, maxWidth: 18 },
      { header: "Estado", align: "center", minWidth: 14, maxWidth: 16 },
      { header: "Monto Mensual", align: "right", minWidth: 15, maxWidth: 18 },
      { header: "Pendiente Est.", align: "right", minWidth: 15, maxWidth: 18 },
      { header: "Moneda", align: "center", minWidth: 10, maxWidth: 12 },
      { header: "Notas", align: "left", minWidth: 20, maxWidth: 34, wrap: true },
    ];

    const headerIdx = addSheetBanner(
      wsBills,
      billSpecs.length,
      "Servicios Básicos y Pagos Mensuales",
      baseSubtitle,
      "FFD97706",
    );
    writeTableHeader(wsBills, headerIdx, billSpecs, "FFD97706", true, true);

    const firstRow = headerIdx + 1;
    billsList.forEach((b, idx) => {
      const pendingVal = b.isActive && b.isPendingThisMonth ? b.estimatedDueTotal : 0;
      const row = wsBills.addRow([
        b.name,
        b.billingType === "VARIABLE" ? "Consumo variable" : "Tarifa fija",
        b.isAutoDebit ? "Sí" : "No",
        formatDateOnly(b.nextDueDate),
        !b.isActive
          ? "Pausado"
          : BILL_STATUS_LABELS[b.billStatus] || b.billStatus,
        b.amount,
        pendingVal,
        CURRENCY_SHORT[b.currency] || b.currency,
        b.notes?.trim() || "—",
      ]);
      styleDataRow(row, idx, billSpecs);
      row.getCell(6).numFmt = NUM_FMT_MONEY;
      row.getCell(7).numFmt = NUM_FMT_MONEY;
      row.getCell(5).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: {
          argb: !b.isActive
            ? "FF64748B"
            : b.billStatus === "OVERDUE"
              ? "FFE11D48"
              : b.billStatus === "DUE_SOON"
                ? "FFD97706"
                : "FF059669",
        },
      };
    });

    const lastRow = wsBills.rowCount;
    const totRow = wsBills.addRow([
      `TOTAL SERVICIOS (${billsList.length})`,
      "",
      "",
      "",
      "",
      { formula: `SUM(F${firstRow}:F${lastRow})` },
      { formula: `SUM(G${firstRow}:G${lastRow})` },
      curLabel,
      "",
    ]);
    styleTotalRow(totRow, billSpecs, "FFFFFBEB", "FF0F172A");
    totRow.getCell(6).numFmt = NUM_FMT_MONEY;
    totRow.getCell(7).numFmt = NUM_FMT_MONEY;

    autoFitColumns(wsBills, billSpecs, headerIdx, totRow.number);
    addCreditFooter(wsBills, billSpecs.length);
  }

  // SHEET 7: RECORDATORIOS
  const remindersList = data.reminders ?? [];
  if (data.sections.reminders && remindersList.length > 0) {
    const wsRem = wb.addWorksheet("Recordatorios");
    configurePrintLandscape(wsRem);

    const remSpecs: ColumnSpec[] = [
      { header: "Recordatorio", align: "left", minWidth: 28, maxWidth: 40, wrap: true },
      { header: "Frecuencia", align: "center", minWidth: 16, maxWidth: 18 },
      { header: "Próximo Aviso", align: "center", minWidth: 20, maxWidth: 24 },
      { header: "Estado", align: "center", minWidth: 16, maxWidth: 18 },
      { header: "Notas", align: "left", minWidth: 24, maxWidth: 42, wrap: true },
    ];

    const headerIdx = addSheetBanner(
      wsRem,
      remSpecs.length,
      "Recordatorios Programados",
      baseSubtitle,
      "FF0284C7",
    );
    writeTableHeader(wsRem, headerIdx, remSpecs, "FF0284C7", true, true);

    remindersList.forEach((r, idx) => {
      const statusLabel = !r.isEnabled
        ? "Desactivado"
        : r.isDue
          ? "Pendiente ahora"
          : "Activo";
      const row = wsRem.addRow([
        r.title,
        REMINDER_REPEAT_LABELS[r.repeat] || r.repeat,
        formatDateTime(r.remindAt),
        statusLabel,
        r.notes?.trim() || "—",
      ]);
      styleDataRow(row, idx, remSpecs);
      row.getCell(4).font = {
        name: "Calibri",
        bold: true,
        size: 10,
        color: {
          argb: !r.isEnabled
            ? "FF64748B"
            : r.isDue
              ? "FFD97706"
              : "FF059669",
        },
      };
    });

    autoFitColumns(wsRem, remSpecs, headerIdx, wsRem.rowCount);
    addCreditFooter(wsRem, remSpecs.length);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(
    blob,
    `finly-reporte-${data.periodSlug}-${todaySlug(data.generatedAt)}.xlsx`,
  );
}

// ============================================================================
// 5. DEDICATED .XLSX EXPORTS FOR TRANSACTIONS & INVENTORY PAGES
// ============================================================================

export async function exportTransactionsExcel(
  items: TransactionItem[],
  periodSlug: string,
  meta?: TransactionsExcelMeta,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const now = new Date();
  wb.creator = "Finly — Jhunior Sonco";
  wb.created = now;

  const parts: string[] = [];
  if (meta?.userName) parts.push(`Titular: ${meta.userName}`);
  parts.push(`Período: ${meta?.periodLabel || periodSlug}`);
  if (meta?.filterSummary) parts.push(`Filtros: ${meta.filterSummary}`);
  parts.push(`Registros: ${items.length}`);
  parts.push(`Generado: ${formatDateTime(now.toISOString())}`);
  const subtitle = parts.join("  ·  ");

  buildTransactionsSheet(wb, items, subtitle);
  if (items.length > 0) {
    buildTransactionsBreakdownSheet(wb, items, subtitle);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(
    blob,
    `finly-movimientos-${periodSlug}-${todaySlug(now)}.xlsx`,
  );
}

export async function exportInventoryExcel(
  items: ResaleItem[],
  currency: Currency,
  userName?: string,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const now = new Date();
  wb.creator = "Finly — Jhunior Sonco";
  wb.created = now;

  const curLabel = CURRENCY_SHORT[currency] || currency;
  const parts: string[] = [];
  if (userName) parts.push(`Titular: ${userName}`);
  parts.push(`Moneda: ${curLabel}`);
  parts.push(`Lotes: ${items.length}`);
  parts.push(`Generado: ${formatDateTime(now.toISOString())}`);

  buildInventorySheets(wb, items, parts.join("  ·  "), "Inventario");

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(blob, `finly-inventario-${currency}-${todaySlug(now)}.xlsx`);
}
