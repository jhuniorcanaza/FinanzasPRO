import type {
  AccountItem,
  Currency,
  DebtItem,
  GoalItem,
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
  debts: DebtItem[];
  sections: {
    accounts: boolean;
    transactions: boolean;
    inventory: boolean;
    goals: boolean;
    debts: boolean;
  };
}

const TX_TYPE_LABELS: Record<string, string> = {
  INCOME: "Ingreso",
  EXPENSE: "Gasto",
  TRANSFER: "Traspaso",
  RESALE_PURCHASE: "Compra Inventario",
  RESALE_EXTRA_COST: "Costo Extra Inv.",
  RESALE_SALE: "Venta Inventario",
  GOAL_CONTRIBUTION: "Aporte Meta",
  GOAL_WITHDRAWAL: "Retiro Meta",
  ADJUSTMENT: "Ajuste de Saldo",
};

const RESALE_STATUS_LABELS: Record<string, string> = {
  IN_STOCK: "En stock",
  IN_REPAIR: "En reparación",
  RESERVED: "Reservado",
  SOLD: "Vendido",
};

function todaySlug(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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

  const addSectionTitle = (title: string) => {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, cursorY);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, cursorY + 1.8, pageWidth - margin, cursorY + 1.8);
    cursorY += 5;
  };

  const getLastTableY = () =>
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? cursorY;

  // SECTION 1: ACCOUNTS
  if (data.sections.accounts && data.accounts.length > 0) {
    addSectionTitle("1. Cuentas y Bancos Activos");
    const nonArchived = data.accounts.filter((a) => !a.isArchived);
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Cuenta / Banco", "Tipo", "Ámbito", "Moneda", "Saldo Actual"]],
      body: nonArchived.map((a) => [
        a.name,
        ACCOUNT_TYPE_LABELS[a.type] || a.type,
        a.isBusinessCapital ? "Capital de Negocio" : "Personal",
        a.currency,
        formatMoney(a.currentBalance, a.currency),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 4: { halign: "right", fontStyle: "bold" } },
    });
    cursorY = getLastTableY() + 8;
  }

  // SECTION 2: CATEGORY BREAKDOWN
  if (
    data.sections.transactions &&
    data.analytics &&
    data.analytics.byCategory.length > 0
  ) {
    addSectionTitle("2. Distribución de Gastos por Categoría");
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
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold" },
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
    addSectionTitle("3. Inventario, Lotes y Ganancias");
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
      headStyles: { fillColor: [2, 132, 199], textColor: [255, 255, 255], fontStyle: "bold" },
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
    addSectionTitle("4. Objetivos de Ahorro");
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [["Objetivo", "Ahorrado", "Meta", "Avance", "Cuota Diaria", "Falta"]],
      body: data.goals.map((g) => [
        g.name,
        formatMoney(g.currentAmount, g.currency),
        formatMoney(g.targetAmount, g.currency),
        `${g.progressPercent}%`,
        formatMoney(g.requiredPerDay, g.currency),
        formatMoney(g.remainingAmount, g.currency),
      ]),
      styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
      headStyles: { fillColor: [124, 58, 237], textColor: [255, 255, 255], fontStyle: "bold" },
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

  // SECTION 5: DEBTS
  if (data.sections.debts && data.debts.length > 0) {
    addSectionTitle("5. Control de Deudas (Me deben / Debo)");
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
        d.status === "PAID" ? "Saldada" : "Pendiente",
      ]),
      styles: { fontSize: 8, cellPadding: 2.3, textColor: [30, 41, 59] },
      headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right", fontStyle: "bold" },
      },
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
        const isOut =
          tx.type === "EXPENSE" ||
          tx.type === "RESALE_PURCHASE" ||
          tx.type === "RESALE_EXTRA_COST" ||
          tx.type === "GOAL_CONTRIBUTION";
        const prefix = tx.type === "TRANSFER" ? "↔ " : isOut ? "-" : "+";
        return [
          formatDateTime(tx.date),
          TX_TYPE_LABELS[tx.type] || tx.type,
          tx.description,
          tx.category?.name ?? "—",
          tx.account.name,
          `${prefix}${formatMoney(tx.amount, tx.currency)}`,
        ];
      }),
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 28 },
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
// 2. REAL MULTI-SHEET EXCEL (.xlsx) REPORTS (ExcelJS)
// ============================================================================

function styleHeaderRow(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sheet: any,
  rowIndex = 1,
  argbBg = "FF059669",
) {
  const row = sheet.getRow(rowIndex);
  row.height = 24;
  row.eachCell((cell: {
    font: unknown;
    fill: unknown;
    alignment: unknown;
    border: unknown;
  }) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: argbBg },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });
  sheet.views = [{ state: "frozen", ySplit: rowIndex }];
}

export async function exportFullExcelReport(
  data: FullReportPayload,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Finly — Jhunior Sonco";
  wb.created = data.generatedAt;

  const cur = data.currency;
  const activeAccounts = data.accounts.filter((a) => !a.isArchived);
  const totalBalanceCur = activeAccounts
    .filter((a) => a.currency === cur)
    .reduce((sum, a) => sum + a.currentBalance, 0);

  // SHEET 1: RESUMEN Y CUENTAS
  const wsSummary = wb.addWorksheet("Resumen y Cuentas");
  wsSummary.columns = [
    { key: "c1", width: 28 },
    { key: "c2", width: 22 },
    { key: "c3", width: 22 },
    { key: "c4", width: 14 },
    { key: "c5", width: 18 },
  ];

  wsSummary.addRow(["FINLY — REPORTE FINANCIERO COMPLETO"]);
  wsSummary.getRow(1).font = {
    bold: true,
    size: 14,
    color: { argb: "FF059669" },
  };
  wsSummary.addRow([
    "Titular",
    data.userName,
    "Período",
    data.periodLabel,
    "",
  ]);
  wsSummary.addRow([
    "Correo",
    data.userEmail,
    "Generado",
    formatDateTime(data.generatedAt.toISOString()),
    "",
  ]);
  wsSummary.addRow([]);

  wsSummary.addRow(["INDICADOR CLAVE", "MONTO", "MONEDA"]);
  styleHeaderRow(wsSummary, 5, "FF0F172A");

  const kpiRows = [
    ["Balance Total en Cuentas", totalBalanceCur, cur],
    ["Ingresos del Período", data.analytics?.totals.income ?? 0, cur],
    ["Gastos Personales del Período", data.analytics?.totals.expense ?? 0, cur],
    [
      "Balance Neto Personal",
      (data.analytics?.totals.income ?? 0) -
        (data.analytics?.totals.expense ?? 0),
      cur,
    ],
    ...(data.resaleSummary
      ? [
          ["Capital en Stock (Inventario)", data.resaleSummary.capitalInStock, cur],
          ["Ganancia Inventario (Mes)", data.resaleSummary.profitThisMonth, cur],
          ["Ganancia Inventario (Histórica)", data.resaleSummary.profitAllTime, cur],
        ]
      : []),
  ];
  for (const r of kpiRows) {
    const added = wsSummary.addRow(r);
    added.getCell(2).numFmt = "#,##0.00";
    added.getCell(2).font = { bold: true };
  }

  if (data.sections.accounts && activeAccounts.length > 0) {
    wsSummary.addRow([]);
    const headerIdx = wsSummary.rowCount + 1;
    wsSummary.addRow([
      "Cuenta / Banco",
      "Tipo",
      "Ámbito",
      "Moneda",
      "Saldo Actual",
    ]);
    styleHeaderRow(wsSummary, headerIdx, "FF059669");

    for (const acc of activeAccounts) {
      const row = wsSummary.addRow([
        acc.name,
        ACCOUNT_TYPE_LABELS[acc.type] || acc.type,
        acc.isBusinessCapital ? "Capital de Negocio" : "Personal",
        acc.currency,
        acc.currentBalance,
      ]);
      row.getCell(5).numFmt = "#,##0.00";
    }
  }

  // SHEET 2: MOVIMIENTOS
  if (data.sections.transactions) {
    const wsTx = wb.addWorksheet("Movimientos");
    wsTx.columns = [
      { header: "Fecha y Hora", key: "date", width: 20 },
      { header: "Tipo", key: "type", width: 18 },
      { header: "Ámbito", key: "scope", width: 14 },
      { header: "Descripción", key: "desc", width: 34 },
      { header: "Categoría", key: "cat", width: 18 },
      { header: "Cuenta / Banco", key: "acc", width: 20 },
      { header: "Monto", key: "amount", width: 15 },
      { header: "Moneda", key: "cur", width: 10 },
      { header: "Notas", key: "notes", width: 28 },
    ];
    styleHeaderRow(wsTx, 1, "FF059669");

    for (const tx of data.transactions) {
      const row = wsTx.addRow({
        date: formatDateTime(tx.date),
        type: TX_TYPE_LABELS[tx.type] || tx.type,
        scope: tx.scope,
        desc: tx.description,
        cat: tx.category?.name ?? "",
        acc: tx.account.name,
        amount: tx.amount,
        cur: tx.currency,
        notes: tx.notes ?? "",
      });
      row.getCell("amount").numFmt = "#,##0.00";
    }
  }

  // SHEET 3: INVENTARIO Y VENTAS
  if (data.sections.inventory && data.resaleItems.length > 0) {
    const wsInv = wb.addWorksheet("Inventario y Ventas");
    wsInv.columns = [
      { header: "Producto", key: "name", width: 30 },
      { header: "Estado", key: "status", width: 14 },
      { header: "Cantidad", key: "qty", width: 10 },
      { header: "Vendidos", key: "sold", width: 10 },
      { header: "En Stock", key: "rem", width: 10 },
      { header: "Origen", key: "source", width: 20 },
      { header: "Fecha Compra", key: "date", width: 18 },
      { header: "Compra Total", key: "buy", width: 15 },
      { header: "Costo Unitario", key: "unit", width: 15 },
      { header: "Costos Extra", key: "extra", width: 14 },
      { header: "Capital en Stock", key: "cap", width: 16 },
      { header: "Vendido Total", key: "sale", width: 15 },
      { header: "Ganancia Neta", key: "profit", width: 15 },
      { header: "ROI %", key: "roi", width: 10 },
      { header: "Moneda", key: "cur", width: 10 },
    ];
    styleHeaderRow(wsInv, 1, "FF0284C7");

    for (const it of data.resaleItems) {
      const row = wsInv.addRow({
        name: it.name,
        status: RESALE_STATUS_LABELS[it.status] || it.status,
        qty: it.quantity,
        sold: it.soldQuantity,
        rem: it.remainingQuantity,
        source: it.source ?? "",
        date: formatDateTime(it.purchaseDate),
        buy: it.purchasePrice,
        unit: it.unitCost,
        extra: it.extraCostsTotal,
        cap: it.remainingCapitalInStock,
        sale: it.salePrice ?? "",
        profit: it.netProfit ?? "",
        roi: it.roiPercent !== null ? it.roiPercent / 100 : "",
        cur: it.currency,
      });
      for (const col of ["buy", "unit", "extra", "cap", "sale", "profit"]) {
        if (typeof row.getCell(col).value === "number") {
          row.getCell(col).numFmt = "#,##0.00";
        }
      }
      if (typeof row.getCell("roi").value === "number") {
        row.getCell("roi").numFmt = "0.0%";
      }
    }
  }

  // SHEET 4: OBJETIVOS
  if (data.sections.goals && data.goals.length > 0) {
    const wsGoals = wb.addWorksheet("Objetivos");
    wsGoals.columns = [
      { header: "Objetivo", key: "name", width: 28 },
      { header: "Estado", key: "status", width: 14 },
      { header: "Ahorrado", key: "curr", width: 15 },
      { header: "Meta Total", key: "target", width: 15 },
      { header: "Falta", key: "rem", width: 15 },
      { header: "Avance %", key: "pct", width: 12 },
      { header: "Cuota Diaria", key: "day", width: 14 },
      { header: "Cuota Mensual", key: "month", width: 15 },
      { header: "Moneda", key: "cur", width: 10 },
    ];
    styleHeaderRow(wsGoals, 1, "FF7C3AED");

    for (const g of data.goals) {
      const row = wsGoals.addRow({
        name: g.name,
        status: g.status,
        curr: g.currentAmount,
        target: g.targetAmount,
        rem: g.remainingAmount,
        pct: g.progressPercent / 100,
        day: g.requiredPerDay,
        month: g.requiredPerMonth,
        cur: g.currency,
      });
      for (const col of ["curr", "target", "rem", "day", "month"]) {
        row.getCell(col).numFmt = "#,##0.00";
      }
      row.getCell("pct").numFmt = "0.0%";
    }
  }

  // SHEET 5: DEUDAS
  if (data.sections.debts && data.debts.length > 0) {
    const wsDebts = wb.addWorksheet("Deudas");
    wsDebts.columns = [
      { header: "Persona", key: "person", width: 26 },
      { header: "Tipo", key: "type", width: 14 },
      { header: "Estado", key: "status", width: 14 },
      { header: "Monto Total", key: "total", width: 15 },
      { header: "Pagado / Cobrado", key: "paid", width: 16 },
      { header: "Saldo Pendiente", key: "rem", width: 16 },
      { header: "Moneda", key: "cur", width: 10 },
      { header: "Notas", key: "notes", width: 30 },
    ];
    styleHeaderRow(wsDebts, 1, "FFD97706");

    for (const d of data.debts) {
      const row = wsDebts.addRow({
        person: d.personName,
        type: d.type === "RECEIVABLE" ? "Me deben" : "Yo debo",
        status: d.status === "PAID" ? "Saldada" : "Pendiente",
        total: d.totalAmount,
        paid: d.paidAmount,
        rem: d.remainingAmount,
        cur: d.currency,
        notes: d.notes ?? "",
      });
      for (const col of ["total", "paid", "rem"]) {
        row.getCell(col).numFmt = "#,##0.00";
      }
    }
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
// 3. DEDICATED .XLSX EXPORTS FOR TRANSACTIONS & INVENTORY PAGES
// ============================================================================

export async function exportTransactionsExcel(
  items: TransactionItem[],
  periodSlug: string,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Finly — Jhunior Sonco";

  const ws = wb.addWorksheet("Movimientos");
  ws.columns = [
    { header: "Fecha y Hora", key: "date", width: 20 },
    { header: "Tipo", key: "type", width: 18 },
    { header: "Ámbito", key: "scope", width: 14 },
    { header: "Descripción", key: "desc", width: 34 },
    { header: "Categoría", key: "cat", width: 18 },
    { header: "Cuenta / Banco", key: "acc", width: 20 },
    { header: "Monto", key: "amount", width: 15 },
    { header: "Moneda", key: "cur", width: 10 },
    { header: "Notas", key: "notes", width: 28 },
  ];
  styleHeaderRow(ws, 1, "FF059669");

  for (const tx of items) {
    const row = ws.addRow({
      date: formatDateTime(tx.date),
      type: TX_TYPE_LABELS[tx.type] || tx.type,
      scope: tx.scope,
      desc: tx.description,
      cat: tx.category?.name ?? "",
      acc: tx.account.name,
      amount: tx.amount,
      cur: tx.currency,
      notes: tx.notes ?? "",
    });
    row.getCell("amount").numFmt = "#,##0.00";
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(
    blob,
    `finly-movimientos-${periodSlug}-${todaySlug()}.xlsx`,
  );
}

export async function exportInventoryExcel(
  items: ResaleItem[],
  currency: Currency,
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Finly — Jhunior Sonco";

  const wsInv = wb.addWorksheet("Inventario");
  wsInv.columns = [
    { header: "Producto", key: "name", width: 30 },
    { header: "Estado", key: "status", width: 14 },
    { header: "Cantidad", key: "qty", width: 10 },
    { header: "Vendidos", key: "sold", width: 10 },
    { header: "En Stock", key: "rem", width: 10 },
    { header: "Origen", key: "source", width: 20 },
    { header: "Fecha Compra", key: "date", width: 18 },
    { header: "Compra Total", key: "buy", width: 15 },
    { header: "Costo Unitario", key: "unit", width: 15 },
    { header: "Costos Extra", key: "extra", width: 14 },
    { header: "Capital en Stock", key: "cap", width: 16 },
    { header: "Vendido Total", key: "sale", width: 15 },
    { header: "Ganancia Neta", key: "profit", width: 15 },
    { header: "ROI %", key: "roi", width: 10 },
    { header: "Moneda", key: "cur", width: 10 },
  ];
  styleHeaderRow(wsInv, 1, "FF0284C7");

  const partialSalesRows: Array<{
    product: string;
    date: string;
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

  for (const it of items) {
    const row = wsInv.addRow({
      name: it.name,
      status: RESALE_STATUS_LABELS[it.status] || it.status,
      qty: it.quantity,
      sold: it.soldQuantity,
      rem: it.remainingQuantity,
      source: it.source ?? "",
      date: formatDateTime(it.purchaseDate),
      buy: it.purchasePrice,
      unit: it.unitCost,
      extra: it.extraCostsTotal,
      cap: it.remainingCapitalInStock,
      sale: it.salePrice ?? "",
      profit: it.netProfit ?? "",
      roi: it.roiPercent !== null ? it.roiPercent / 100 : "",
      cur: it.currency,
    });
    for (const col of ["buy", "unit", "extra", "cap", "sale", "profit"]) {
      if (typeof row.getCell(col).value === "number") {
        row.getCell(col).numFmt = "#,##0.00";
      }
    }
    if (typeof row.getCell("roi").value === "number") {
      row.getCell("roi").numFmt = "0.0%";
    }

    for (const s of it.sales ?? []) {
      partialSalesRows.push({
        product: it.name,
        date: formatDateTime(s.saleDate),
        qty: s.quantity,
        salePrice: s.salePrice,
        unitSalePrice: s.unitSalePrice,
        allocatedCost: s.allocatedCost,
        deliveryCost: s.deliveryCost,
        netProfit: s.netProfit,
        roi: s.roiPercent / 100,
        account: s.saleAccount.name,
        buyer: s.buyerName ?? "",
        cur: s.currency,
      });
    }
  }

  if (partialSalesRows.length > 0) {
    const wsSales = wb.addWorksheet("Ventas Detalladas");
    wsSales.columns = [
      { header: "Producto", key: "product", width: 30 },
      { header: "Fecha Venta", key: "date", width: 18 },
      { header: "Unidades", key: "qty", width: 10 },
      { header: "Monto Venta", key: "salePrice", width: 15 },
      { header: "Precio c/u", key: "unitSalePrice", width: 14 },
      { header: "Costo Asignado", key: "allocatedCost", width: 15 },
      { header: "Costo Envío", key: "deliveryCost", width: 14 },
      { header: "Ganancia Neta", key: "netProfit", width: 15 },
      { header: "ROI %", key: "roi", width: 10 },
      { header: "Cuenta Cobro", key: "account", width: 18 },
      { header: "Comprador", key: "buyer", width: 20 },
      { header: "Moneda", key: "cur", width: 10 },
    ];
    styleHeaderRow(wsSales, 1, "FF059669");

    for (const s of partialSalesRows) {
      const row = wsSales.addRow(s);
      for (const col of [
        "salePrice",
        "unitSalePrice",
        "allocatedCost",
        "deliveryCost",
        "netProfit",
      ]) {
        row.getCell(col).numFmt = "#,##0.00";
      }
      row.getCell("roi").numFmt = "0.0%";
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(blob, `finly-inventario-${currency}-${todaySlug()}.xlsx`);
}
