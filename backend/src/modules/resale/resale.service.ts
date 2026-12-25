import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Account,
  AccountType,
  Currency,
  Prisma,
  ResaleStatus,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { getTimeZoneBoundaries } from '../../common/utils/timezone.util';
import { CreateResaleItemDto } from './dto/create-resale-item.dto';
import { AddExtraCostDto, LinkExpenseDto } from './dto/extra-cost.dto';
import { SellResaleItemDto } from './dto/sell-resale-item.dto';
import { UpdateResaleItemDto } from './dto/update-resale-item.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function daysBetween(start: Date, end: Date): number {
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

const RESALE_ITEM_INCLUDE = {
  transactions: {
    include: {
      account: {
        select: { id: true, name: true, currency: true, color: true },
      },
    },
  },
  sales: {
    include: {
      saleAccount: {
        select: { id: true, name: true, currency: true, color: true },
      },
      tradeInItem: {
        select: { id: true, name: true, status: true, purchasePrice: true },
      },
    },
    orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.ResaleItemInclude;

type FullResaleItem = Prisma.ResaleItemGetPayload<{
  include: typeof RESALE_ITEM_INCLUDE;
}>;

const TX_OPTIONS = { maxWait: 15_000, timeout: 35_000 };

@Injectable()
export class ResaleService {
  constructor(private readonly prisma: PrismaService) {}

  private formatItem(item: FullResaleItem) {
    const quantity = Math.max(1, item.quantity || 1);
    const salesList = item.sales ?? [];
    const soldQuantity =
      salesList.length > 0
        ? salesList.reduce((acc, s) => acc + s.quantity, 0)
        : Math.min(quantity, Math.max(0, item.soldQuantity || 0));
    const remainingQuantity = Math.max(0, quantity - soldQuantity);

    const purchasePrice = toNumber(item.purchasePrice);
    const extraCostsTotal = toNumber(item.extraCostsTotal);
    const totalDeliveryCosts = round2(
      salesList.reduce((sum, s) => sum + toNumber(s.deliveryCost), 0),
    );
    const lotExtraCostsTotal = round2(
      Math.max(0, extraCostsTotal - totalDeliveryCosts),
    );
    const lotBaseCost = round2(purchasePrice + lotExtraCostsTotal);
    const totalInvested = round2(purchasePrice + extraCostsTotal);

    const unitPurchasePrice = round2(purchasePrice / quantity);
    const unitCost = round2(lotBaseCost / quantity);

    const totalAllocatedCostSold = round2(
      salesList.reduce((sum, s) => sum + toNumber(s.allocatedCost), 0),
    );
    const remainingCapitalInStock =
      remainingQuantity === 0
        ? 0
        : salesList.length > 0
          ? round2(Math.max(0, lotBaseCost - totalAllocatedCostSold))
          : round2((lotBaseCost * remainingQuantity) / quantity);

    const salePrice =
      item.salePrice !== null ? toNumber(item.salePrice) : null;
    const netProfit =
      item.netProfit !== null ? toNumber(item.netProfit) : null;

    // ROI computed on actual cost basis of units sold so partial sales report true margin
    const costBasisOfSold =
      salesList.length > 0
        ? round2(totalAllocatedCostSold + totalDeliveryCosts)
        : totalInvested;
    const roiPercent =
      netProfit !== null && costBasisOfSold > 0
        ? Number(((netProfit / costBasisOfSold) * 100).toFixed(1))
        : null;

    const endDate =
      remainingQuantity === 0 && item.saleDate ? item.saleDate : new Date();
    const daysInStock = daysBetween(item.purchaseDate, endDate);

    const deliveryTxIds = new Set(
      salesList.map((s) => s.deliveryTransactionId).filter(Boolean),
    );

    const formattedSales = [...salesList]
      .sort((a, b) => b.saleDate.getTime() - a.saleDate.getTime())
      .map((s) => {
        const sPrice = toNumber(s.salePrice);
        const sDeliv = toNumber(s.deliveryCost);
        const sAlloc = toNumber(s.allocatedCost);
        const sProfit = toNumber(s.netProfit);
        const sTradeInVal = toNumber(s.tradeInValue);
        const sCashPaidExtra = toNumber(s.cashPaidExtra);
        const sCashReceived = round2(
          Math.max(0, sPrice - sTradeInVal + sCashPaidExtra),
        );
        const sCostBasis = round2(sAlloc + sDeliv);

        const matchingSaleTxs = item.transactions.filter(
          (tx) =>
            tx.type === TransactionType.RESALE_SALE &&
            (tx.resaleSaleId === s.id ||
              (Boolean(s.saleTransactionId) && tx.id === s.saleTransactionId)),
        );
        const paymentSplits =
          matchingSaleTxs.length > 0
            ? matchingSaleTxs.map((tx) => ({
                accountId: tx.account.id,
                accountName: tx.account.name,
                color: tx.account.color,
                amount: toNumber(tx.amount),
              }))
            : sCashReceived > 0 && s.saleAccount
              ? [
                  {
                    accountId: s.saleAccount.id,
                    accountName: s.saleAccount.name,
                    color: s.saleAccount.color,
                    amount: sCashReceived,
                  },
                ]
              : [];

        return {
          id: s.id,
          quantity: s.quantity,
          salePrice: sPrice,
          unitSalePrice: round2(sPrice / Math.max(1, s.quantity)),
          deliveryCost: sDeliv,
          allocatedCost: sAlloc,
          netProfit: sProfit,
          tradeInValue: sTradeInVal,
          cashPaidExtra: sCashPaidExtra,
          cashReceived: sCashReceived,
          isTradeIn: sTradeInVal > 0 || Boolean(s.tradeInItemId),
          tradeInItem: s.tradeInItem
            ? {
                id: s.tradeInItem.id,
                name: s.tradeInItem.name,
                status: s.tradeInItem.status,
                value: toNumber(s.tradeInItem.purchasePrice),
              }
            : null,
          roiPercent:
            sCostBasis > 0
              ? Number(((sProfit / sCostBasis) * 100).toFixed(1))
              : 0,
          currency: s.currency,
          saleDate: s.saleDate,
          buyerName: s.buyerName,
          notes: s.notes,
          saleAccount: s.saleAccount,
          paymentSplits,
          saleTransactionId: s.saleTransactionId,
          deliveryTransactionId: s.deliveryTransactionId,
        };
      });

    return {
      id: item.id,
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      source: item.source,
      status: item.status,
      currency: item.currency,
      quantity,
      soldQuantity,
      remainingQuantity,
      unitPurchasePrice,
      unitCost,
      purchasePrice,
      purchaseDate: item.purchaseDate,
      extraCostsTotal,
      lotExtraCostsTotal,
      lotBaseCost,
      totalInvested,
      remainingCapitalInStock,
      salePrice,
      saleDate: item.saleDate,
      netProfit,
      roiPercent,
      daysInStock,
      buyerName: item.buyerName,
      notes: item.notes,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      sales: formattedSales,
      transactions: item.transactions
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .map((tx) => ({
          id: tx.id,
          type: tx.type,
          amount: toNumber(tx.amount),
          currency: tx.currency,
          description: tx.description,
          notes: tx.notes,
          date: tx.date,
          isSaleDeliveryCost: deliveryTxIds.has(tx.id),
          account: tx.account,
        })),
    };
  }

  private async recalculateLotFinancials(
    tx: Prisma.TransactionClient,
    itemId: string,
  ): Promise<FullResaleItem> {
    const item = await tx.resaleItem.findUniqueOrThrow({
      where: { id: itemId },
      include: RESALE_ITEM_INCLUDE,
    });

    const quantity = Math.max(1, item.quantity || 1);
    const sales = item.sales;

    const totalDeliveryCosts = round2(
      sales.reduce((sum, s) => sum + toNumber(s.deliveryCost), 0),
    );
    const lotExtraCosts = round2(
      Math.max(0, toNumber(item.extraCostsTotal) - totalDeliveryCosts),
    );
    const lotBaseCost = round2(toNumber(item.purchasePrice) + lotExtraCosts);

    let runningQty = 0;
    let runningAllocated = 0;
    let totalSalePrice = 0;
    let totalNetProfit = 0;
    let latestSaleDate: Date | null = null;
    const distinctBuyers = new Set<string>();

    for (const sale of sales) {
      const nextRunningQty = runningQty + sale.quantity;
      const allocatedCost =
        nextRunningQty >= quantity
          ? round2(Math.max(0, lotBaseCost - runningAllocated))
          : round2((lotBaseCost * sale.quantity) / quantity);

      const sPrice = toNumber(sale.salePrice);
      const sDeliv = toNumber(sale.deliveryCost);
      const netProfit = round2(sPrice - sDeliv - allocatedCost);

      if (
        toNumber(sale.allocatedCost) !== allocatedCost ||
        toNumber(sale.netProfit) !== netProfit
      ) {
        await tx.resaleSale.update({
          where: { id: sale.id },
          data: {
            allocatedCost: new Prisma.Decimal(allocatedCost),
            netProfit: new Prisma.Decimal(netProfit),
          },
        });
      }

      runningQty = nextRunningQty;
      runningAllocated = round2(runningAllocated + allocatedCost);
      totalSalePrice = round2(totalSalePrice + sPrice);
      totalNetProfit = round2(totalNetProfit + netProfit);
      if (!latestSaleDate || sale.saleDate > latestSaleDate) {
        latestSaleDate = sale.saleDate;
      }
      if (sale.buyerName?.trim()) {
        distinctBuyers.add(sale.buyerName.trim());
      }
    }

    const nextStatus =
      runningQty >= quantity
        ? ResaleStatus.SOLD
        : item.status === ResaleStatus.SOLD
          ? ResaleStatus.IN_STOCK
          : item.status;

    const buyerSummary =
      sales.length === 0
        ? null
        : sales.length === 1
          ? sales[0].buyerName
          : distinctBuyers.size === 1
            ? Array.from(distinctBuyers)[0]
            : `${sales.length} ventas`;

    return tx.resaleItem.update({
      where: { id: item.id },
      data: {
        soldQuantity: runningQty,
        status: nextStatus,
        salePrice:
          runningQty > 0 ? new Prisma.Decimal(totalSalePrice) : null,
        netProfit:
          runningQty > 0 ? new Prisma.Decimal(totalNetProfit) : null,
        saleDate: runningQty > 0 ? latestSaleDate : null,
        buyerName: buyerSummary,
      },
      include: RESALE_ITEM_INCLUDE,
    });
  }

  async findAll(
    userId: string,
    query: {
      status?: 'ALL' | 'ACTIVE' | ResaleStatus;
      currency?: Currency;
      search?: string;
    },
    timeZone?: string,
  ) {
    const currency = query.currency ?? Currency.BOB;

    // Fetch all 4 tables in ONE single parallel network roundtrip instead of
    // Prisma's 3-4 sequential nested include queries across Brazil latency!
    const [rawItems, rawTransactions, rawSales, userAccounts] =
      await Promise.all([
        this.prisma.resaleItem.findMany({
          where: { userId, currency },
          orderBy: [{ status: 'asc' }, { purchaseDate: 'desc' }],
        }),
        this.prisma.transaction.findMany({
          where: { userId, resaleItemId: { not: null } },
          select: {
            id: true,
            resaleItemId: true,
            resaleSaleId: true,
            type: true,
            amount: true,
            currency: true,
            description: true,
            notes: true,
            date: true,
            accountId: true,
          },
        }),
        this.prisma.resaleSale.findMany({
          where: { userId, currency },
          orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
        }),
        this.prisma.account.findMany({
          where: { userId },
          select: { id: true, name: true, currency: true, color: true },
        }),
      ]);

    const accountMap = new Map(userAccounts.map((a) => [a.id, a]));
    const fallbackAccount = {
      id: '',
      name: 'Cuenta',
      currency,
      color: '#64748b',
    };

    const txByItem = new Map<string, FullResaleItem['transactions']>();
    for (const tx of rawTransactions) {
      if (!tx.resaleItemId) continue;
      const list = txByItem.get(tx.resaleItemId) ?? [];
      list.push({
        ...(tx as unknown as FullResaleItem['transactions'][number]),
        account: accountMap.get(tx.accountId) ?? fallbackAccount,
      });
      txByItem.set(tx.resaleItemId, list);
    }

    const itemSummaryMap = new Map(
      rawItems.map((i) => [
        i.id,
        {
          id: i.id,
          name: i.name,
          status: i.status,
          purchasePrice: i.purchasePrice,
        },
      ]),
    );

    const salesByItem = new Map<string, FullResaleItem['sales']>();
    for (const sale of rawSales) {
      const list = salesByItem.get(sale.resaleItemId) ?? [];
      list.push({
        ...sale,
        saleAccount: sale.saleAccountId
          ? (accountMap.get(sale.saleAccountId) ?? fallbackAccount)
          : null,
        tradeInItem: sale.tradeInItemId
          ? (itemSummaryMap.get(sale.tradeInItemId) ?? null)
          : null,
      });
      salesByItem.set(sale.resaleItemId, list);
    }

    const allItems: FullResaleItem[] = rawItems.map((item) => ({
      ...item,
      transactions: txByItem.get(item.id) ?? [],
      sales: salesByItem.get(item.id) ?? [],
    }));

    const { startOfToday, startOfWeek, startOfMonth } =
      getTimeZoneBoundaries(timeZone);

    let activeItemsCount = 0;
    let totalUnitsInStock = 0;
    let soldItemsCount = 0;
    let totalUnitsSold = 0;
    let capitalInStock = 0;
    let profitToday = 0;
    let profitThisWeek = 0;
    let profitThisMonth = 0;
    let profitAllTime = 0;
    let revenueThisMonth = 0;
    let totalCostBasisSold = 0;

    const formattedAll = allItems.map((item) => this.formatItem(item));

    for (const f of formattedAll) {
      totalUnitsSold += f.soldQuantity;

      if (f.remainingQuantity > 0) {
        activeItemsCount += 1;
        totalUnitsInStock += f.remainingQuantity;
        capitalInStock += f.remainingCapitalInStock;
      } else {
        soldItemsCount += 1;
      }

      if (f.sales.length > 0) {
        for (const s of f.sales) {
          profitAllTime += s.netProfit;
          totalCostBasisSold += s.allocatedCost + s.deliveryCost;

          const soldAt = new Date(s.saleDate);
          if (soldAt >= startOfToday) profitToday += s.netProfit;
          if (soldAt >= startOfWeek) profitThisWeek += s.netProfit;
          if (soldAt >= startOfMonth) {
            profitThisMonth += s.netProfit;
            revenueThisMonth += s.salePrice;
          }
        }
      } else if (f.status === ResaleStatus.SOLD && f.netProfit !== null) {
        // Legacy fallback if an item was SOLD without resale_sales row
        profitAllTime += f.netProfit;
        totalCostBasisSold += f.totalInvested;
        const soldAt = new Date(f.saleDate ?? f.updatedAt);
        if (soldAt >= startOfToday) profitToday += f.netProfit;
        if (soldAt >= startOfWeek) profitThisWeek += f.netProfit;
        if (soldAt >= startOfMonth) {
          profitThisMonth += f.netProfit;
          revenueThisMonth += f.salePrice ?? 0;
        }
      }
    }

    const averageRoiPercent =
      totalCostBasisSold > 0
        ? Number(((profitAllTime / totalCostBasisSold) * 100).toFixed(1))
        : 0;

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const filtered = formattedAll.filter((item) => {
      if (query.status === 'ACTIVE' && item.remainingQuantity === 0) {
        return false;
      }
      if (
        query.status &&
        query.status !== 'ALL' &&
        query.status !== 'ACTIVE' &&
        item.status !== query.status
      ) {
        return false;
      }
      if (searchLower) {
        const hay = [
          item.name,
          item.source,
          item.buyerName,
          item.notes,
          ...item.sales.map((s) => s.buyerName),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    return {
      items: filtered,
      summary: {
        currency,
        activeItemsCount,
        totalUnitsInStock,
        soldItemsCount,
        totalUnitsSold,
        capitalInStock: round2(capitalInStock),
        profitToday: round2(profitToday),
        profitThisWeek: round2(profitThisWeek),
        profitThisMonth: round2(profitThisMonth),
        profitAllTime: round2(profitAllTime),
        revenueThisMonth: round2(revenueThisMonth),
        averageRoiPercent,
      },
    };
  }

  async findOne(userId: string, id: string) {
    const item = await this.prisma.resaleItem.findFirst({
      where: { id, userId },
      include: RESALE_ITEM_INCLUDE,
    });

    if (!item) {
      throw new NotFoundException('Producto no encontrado en tu inventario.');
    }

    return this.formatItem(item);
  }

  async create(userId: string, dto: CreateResaleItemDto) {
    const quantity = dto.quantity ?? 1;
    const purchasePrice = new Prisma.Decimal(dto.purchasePrice);
    const purchaseDate = dto.purchaseDate
      ? new Date(dto.purchaseDate)
      : new Date();
    const initialExtras = dto.initialExtraCosts ?? [];
    const deductFromAccount = dto.deductFromAccount !== false;

    // Normalize single vs. split purchase payments
    const purchaseSplits: Array<{ accountId: string; amount: Prisma.Decimal }> =
      [];
    if (deductFromAccount) {
      if (dto.paymentSplits && dto.paymentSplits.length > 0) {
        const merged = new Map<string, Prisma.Decimal>();
        for (const s of dto.paymentSplits) {
          const dec = new Prisma.Decimal(s.amount);
          const prev = merged.get(s.accountId) ?? new Prisma.Decimal(0);
          merged.set(s.accountId, prev.add(dec));
        }
        let splitSum = new Prisma.Decimal(0);
        for (const [accountId, amount] of merged.entries()) {
          purchaseSplits.push({ accountId, amount });
          splitSum = splitSum.add(amount);
        }
        if (splitSum.sub(purchasePrice).abs().gt(new Prisma.Decimal('0.01'))) {
          throw new BadRequestException(
            `La suma de los pagos divididos (${toNumber(splitSum)}) debe coincidir con el precio de compra (${toNumber(purchasePrice)}).`,
          );
        }
      } else {
        if (!dto.purchaseAccountId) {
          throw new BadRequestException(
            'Selecciona la cuenta desde donde pagaste.',
          );
        }
        purchaseSplits.push({
          accountId: dto.purchaseAccountId,
          amount: purchasePrice,
        });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const uniqueAccountIds = Array.from(
        new Set(
          [
            ...purchaseSplits.map((s) => s.accountId),
            ...initialExtras.map((e) => e.accountId),
          ].filter(Boolean),
        ),
      );

      const accounts =
        uniqueAccountIds.length > 0
          ? await tx.account.findMany({
              where: { userId, id: { in: uniqueAccountIds } },
            })
          : [];

      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      let itemCurrency: Currency = dto.currency ?? Currency.BOB;

      if (deductFromAccount) {
        for (let idx = 0; idx < purchaseSplits.length; idx += 1) {
          const split = purchaseSplits[idx];
          const acc = accountMap.get(split.accountId);
          if (!acc) {
            throw new NotFoundException('Una de las cuentas de compra no existe.');
          }
          if (acc.isArchived) {
            throw new BadRequestException(
              `La cuenta "${acc.name}" está archivada.`,
            );
          }
          if (idx === 0) {
            itemCurrency = acc.currency;
          } else if (acc.currency !== itemCurrency) {
            throw new BadRequestException(
              `No puedes mezclar monedas distintas en un pago dividido ("${acc.name}" está en ${acc.currency} y la compra está en ${itemCurrency}).`,
            );
          }
        }
      }

      const debitByAccount = new Map<string, Prisma.Decimal>();
      for (const split of purchaseSplits) {
        const prev = debitByAccount.get(split.accountId) ?? new Prisma.Decimal(0);
        debitByAccount.set(split.accountId, prev.add(split.amount));
      }

      let extraCostsTotal = new Prisma.Decimal(0);
      for (const extra of initialExtras) {
        const extraAcc = accountMap.get(extra.accountId);
        if (!extraAcc) {
          throw new NotFoundException(
            'Una de las cuentas para costos extra no existe.',
          );
        }
        if (extraAcc.isArchived) {
          throw new BadRequestException(
            `La cuenta "${extraAcc.name}" está archivada.`,
          );
        }
        if (extraAcc.currency !== itemCurrency) {
          throw new BadRequestException(
            `La cuenta "${extraAcc.name}" está en ${extraAcc.currency}, pero el producto se registra en ${itemCurrency}. Usa cuentas en la misma moneda.`,
          );
        }
        const extraAmt = new Prisma.Decimal(extra.amount);
        extraCostsTotal = extraCostsTotal.add(extraAmt);
        const prev = debitByAccount.get(extraAcc.id) ?? new Prisma.Decimal(0);
        debitByAccount.set(extraAcc.id, prev.add(extraAmt));
      }

      for (const [accId, totalDebit] of debitByAccount.entries()) {
        const acc = accountMap.get(accId)!;
        if (
          acc.type !== AccountType.CREDIT_CARD &&
          acc.currentBalance.lt(totalDebit)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${acc.name}". Necesitas ${toNumber(totalDebit)} ${acc.currency} y tienes ${toNumber(acc.currentBalance)} ${acc.currency}.`,
          );
        }
      }

      for (const [accId, totalDebit] of debitByAccount.entries()) {
        await tx.account.update({
          where: { id: accId },
          data: { currentBalance: { decrement: totalDebit } },
        });
      }

      const cleanName = dto.name.trim();
      const item = await tx.resaleItem.create({
        data: {
          userId,
          name: cleanName,
          source: dto.source?.trim() || 'Compra directa',
          description: dto.description?.trim() || null,
          imageUrl: dto.imageUrl?.trim() || null,
          status: dto.status ?? ResaleStatus.IN_STOCK,
          currency: itemCurrency,
          quantity,
          soldQuantity: 0,
          purchasePrice,
          purchaseDate,
          extraCostsTotal,
          notes: dto.notes?.trim() || null,
        },
      });

      if (deductFromAccount && purchaseSplits.length > 0) {
        const qtySuffix = quantity > 1 ? ` (${quantity} unid.)` : '';
        const isSplit = purchaseSplits.length > 1;
        for (const split of purchaseSplits) {
          const splitNote = [
            isSplit ? `Pago dividido (${purchaseSplits.length} cuentas)` : null,
            dto.source?.trim() || null,
          ]
            .filter(Boolean)
            .join(' · ');

          await tx.transaction.create({
            data: {
              userId,
              type: TransactionType.RESALE_PURCHASE,
              scope: TransactionScope.RESALE,
              amount: split.amount,
              currency: itemCurrency,
              accountId: split.accountId,
              resaleItemId: item.id,
              description: `Compra: ${cleanName}${qtySuffix}`,
              notes: splitNote || null,
              date: purchaseDate,
            },
          });
        }
      }

      for (const extra of initialExtras) {
        await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.RESALE_EXTRA_COST,
            scope: TransactionScope.RESALE,
            amount: new Prisma.Decimal(extra.amount),
            currency: itemCurrency,
            accountId: extra.accountId,
            resaleItemId: item.id,
            description: `${extra.description.trim()} (${cleanName})`,
            date: purchaseDate,
          },
        });
      }

      const fullItem = await tx.resaleItem.findUniqueOrThrow({
        where: { id: item.id },
        include: RESALE_ITEM_INCLUDE,
      });

      return this.formatItem(fullItem);
    }, TX_OPTIONS);
  }

  async update(userId: string, id: string, dto: UpdateResaleItemDto) {
    const item = await this.prisma.resaleItem.findFirst({
      where: { id, userId },
    });

    if (!item) {
      throw new NotFoundException('Producto no encontrado.');
    }

    if (item.status === ResaleStatus.SOLD && dto.status) {
      throw new BadRequestException(
        'Todas las unidades de este producto ya figuran vendidas. Si quieres devolver unidades al stock, revierte una venta.',
      );
    }

    const updated = await this.prisma.resaleItem.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.source !== undefined ? { source: dto.source.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description ? dto.description.trim() : null }
          : {}),
        ...(dto.imageUrl !== undefined
          ? { imageUrl: dto.imageUrl ? dto.imageUrl.trim() : null }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes ? dto.notes.trim() : null }
          : {}),
        ...(dto.purchaseDate !== undefined
          ? { purchaseDate: new Date(dto.purchaseDate) }
          : {}),
      },
      include: RESALE_ITEM_INCLUDE,
    });

    return this.formatItem(updated);
  }

  async addExtraCost(userId: string, itemId: string, dto: AddExtraCostDto) {
    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      const account = await tx.account.findFirst({
        where: { id: dto.accountId, userId },
      });
      if (!account) {
        throw new NotFoundException('La cuenta seleccionada no existe.');
      }
      if (account.isArchived) {
        throw new BadRequestException('No puedes usar una cuenta archivada.');
      }
      if (account.currency !== item.currency) {
        throw new BadRequestException(
          `El producto está en ${item.currency} pero la cuenta "${account.name}" está en ${account.currency}.`,
        );
      }
      if (
        account.type !== AccountType.CREDIT_CARD &&
        account.currentBalance.lt(amount)
      ) {
        throw new BadRequestException(
          `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
        );
      }

      await tx.account.update({
        where: { id: account.id },
        data: { currentBalance: { decrement: amount } },
      });

      await tx.transaction.create({
        data: {
          userId,
          type: TransactionType.RESALE_EXTRA_COST,
          scope: TransactionScope.RESALE,
          amount,
          currency: item.currency,
          accountId: account.id,
          resaleItemId: item.id,
          description: `${dto.description.trim()} (${item.name})`,
          notes: dto.notes?.trim() || null,
          date: dto.date ? new Date(dto.date) : new Date(),
        },
      });

      await tx.resaleItem.update({
        where: { id: item.id },
        data: { extraCostsTotal: { increment: amount } },
      });

      const recalculated = await this.recalculateLotFinancials(tx, item.id);
      return this.formatItem(recalculated);
    }, TX_OPTIONS);
  }

  async linkExistingExpense(
    userId: string,
    itemId: string,
    dto: LinkExpenseDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      const existingTx = await tx.transaction.findFirst({
        where: { id: dto.transactionId, userId },
      });
      if (!existingTx) {
        throw new NotFoundException('El gasto seleccionado no existe.');
      }
      if (
        existingTx.type !== TransactionType.EXPENSE ||
        existingTx.scope !== TransactionScope.PERSONAL ||
        existingTx.resaleItemId !== null
      ) {
        throw new BadRequestException(
          'Solo puedes vincular un gasto personal que aún no pertenezca a ningún producto.',
        );
      }
      if (existingTx.currency !== item.currency) {
        throw new BadRequestException(
          `El gasto está en ${existingTx.currency} pero el producto está en ${item.currency}.`,
        );
      }

      await tx.transaction.update({
        where: { id: existingTx.id },
        data: {
          type: TransactionType.RESALE_EXTRA_COST,
          scope: TransactionScope.RESALE,
          resaleItemId: item.id,
          description: existingTx.description.includes(item.name)
            ? existingTx.description
            : `${existingTx.description} (${item.name})`,
        },
      });

      await tx.resaleItem.update({
        where: { id: item.id },
        data: { extraCostsTotal: { increment: existingTx.amount } },
      });

      const recalculated = await this.recalculateLotFinancials(tx, item.id);
      return this.formatItem(recalculated);
    }, TX_OPTIONS);
  }

  async removeExtraCost(userId: string, itemId: string, transactionId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      const costTx = await tx.transaction.findFirst({
        where: {
          id: transactionId,
          userId,
          resaleItemId: itemId,
          type: TransactionType.RESALE_EXTRA_COST,
        },
      });
      if (!costTx) {
        throw new NotFoundException('Costo extra no encontrado.');
      }

      // If this cost was a delivery cost attached to a specific sale, update that sale too
      const attachedSale = await tx.resaleSale.findFirst({
        where: { deliveryTransactionId: costTx.id, userId },
      });

      await tx.account.update({
        where: { id: costTx.accountId },
        data: { currentBalance: { increment: costTx.amount } },
      });

      if (attachedSale) {
        await tx.resaleSale.update({
          where: { id: attachedSale.id },
          data: {
            deliveryCost: new Prisma.Decimal(0),
            deliveryTransactionId: null,
          },
        });
      }

      await tx.transaction.delete({ where: { id: costTx.id } });

      const newExtraTotal = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        item.extraCostsTotal.sub(costTx.amount),
      );

      await tx.resaleItem.update({
        where: { id: item.id },
        data: { extraCostsTotal: newExtraTotal },
      });

      const recalculated = await this.recalculateLotFinancials(tx, item.id);
      return this.formatItem(recalculated);
    }, TX_OPTIONS);
  }

  async sell(userId: string, itemId: string, dto: SellResaleItemDto) {
    const saleDate = dto.saleDate ? new Date(dto.saleDate) : new Date();
    const hasTradeIn = Boolean(dto.tradeIn);
    const tradeInValue = hasTradeIn
      ? new Prisma.Decimal(dto.tradeIn!.value)
      : new Prisma.Decimal(0);

    let salePrice = new Prisma.Decimal(dto.salePrice);
    let cashReceived = salePrice;
    let cashPaidExtra = new Prisma.Decimal(0);

    if (hasTradeIn) {
      const mode =
        dto.tradeInCashMode ??
        (dto.cashPaidExtra && dto.cashPaidExtra > 0
          ? 'PAY'
          : salePrice.gt(tradeInValue)
            ? 'RECEIVE'
            : 'EVEN');

      if (mode === 'RECEIVE') {
        cashReceived = salePrice.sub(tradeInValue);
        if (cashReceived.lte(0)) {
          throw new BadRequestException(
            'Cuando el cliente aumenta dinero, el total de la venta debe ser mayor al valor del equipo recibido.',
          );
        }
        cashPaidExtra = new Prisma.Decimal(0);
      } else if (mode === 'EVEN') {
        salePrice = tradeInValue;
        cashReceived = new Prisma.Decimal(0);
        cashPaidExtra = new Prisma.Decimal(0);
      } else {
        // PAY: tú aumentas dinero por un equipo superior
        if (!dto.cashPaidExtra || dto.cashPaidExtra <= 0) {
          throw new BadRequestException(
            'Indica cuánto dinero aumentas de tu bolsillo en esta permuta.',
          );
        }
        cashPaidExtra = new Prisma.Decimal(dto.cashPaidExtra);
        const impliedSalePrice = tradeInValue.sub(cashPaidExtra);
        if (impliedSalePrice.lte(0)) {
          throw new BadRequestException(
            'El valor del equipo que recibes debe ser mayor al dinero que aumentas (para que tu equipo entregado tenga valor positivo).',
          );
        }
        salePrice = impliedSalePrice;
        cashReceived = new Prisma.Decimal(0);
      }
    }

    // Helper to merge & validate split rows against an expected total
    const normalizeSplits = (
      splitsInput: Array<{ accountId: string; amount: number }> | undefined,
      singleAccountId: string | undefined,
      expectedTotal: Prisma.Decimal,
      missingMsg: string,
      mismatchLabel: string,
    ): Array<{ accountId: string; amount: Prisma.Decimal }> => {
      if (expectedTotal.lte(0)) return [];
      const result: Array<{ accountId: string; amount: Prisma.Decimal }> = [];
      if (splitsInput && splitsInput.length > 0) {
        const merged = new Map<string, Prisma.Decimal>();
        for (const s of splitsInput) {
          const dec = new Prisma.Decimal(s.amount);
          const prev = merged.get(s.accountId) ?? new Prisma.Decimal(0);
          merged.set(s.accountId, prev.add(dec));
        }
        let splitSum = new Prisma.Decimal(0);
        for (const [accountId, amount] of merged.entries()) {
          result.push({ accountId, amount });
          splitSum = splitSum.add(amount);
        }
        if (splitSum.sub(expectedTotal).abs().gt(new Prisma.Decimal('0.01'))) {
          throw new BadRequestException(
            `La suma de ${mismatchLabel} (${toNumber(splitSum)}) debe coincidir con el monto en dinero (${toNumber(expectedTotal)}).`,
          );
        }
        result.sort((a, b) => Number(b.amount.sub(a.amount)));
        return result;
      }
      if (!singleAccountId) {
        throw new BadRequestException(missingMsg);
      }
      return [{ accountId: singleAccountId, amount: expectedTotal }];
    };

    const saleSplits = normalizeSplits(
      dto.paymentSplits,
      dto.saleAccountId,
      cashReceived,
      'Selecciona la cuenta donde entró el dinero.',
      'el cobro dividido',
    );
    const cashPaidSplits = normalizeSplits(
      dto.cashPaidSplits,
      dto.cashPaidAccountId,
      cashPaidExtra,
      'Selecciona la cuenta desde donde pagas tu aumento en la permuta.',
      'tu aumento dividido',
    );

    const primarySaleAccountId = saleSplits[0]?.accountId ?? null;

    return this.prisma.$transaction(async (tx) => {
      const neededAccIds = Array.from(
        new Set([
          ...saleSplits.map((s) => s.accountId),
          ...cashPaidSplits.map((s) => s.accountId),
          ...(dto.deliveryCost ? [dto.deliveryCost.accountId] : []),
        ]),
      );

      const [item, fetchedAccounts] = await Promise.all([
        tx.resaleItem.findFirst({
          where: { id: itemId, userId },
          include: {
            sales: {
              orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
            },
          },
        }),
        neededAccIds.length > 0
          ? tx.account.findMany({
              where: { userId, id: { in: neededAccIds } },
            })
          : Promise.resolve<Account[]>([]),
      ]);

      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      const accMap = new Map(fetchedAccounts.map((a) => [a.id, a]));
      const totalQty = Math.max(1, item.quantity || 1);
      const alreadySold =
        item.sales.length > 0
          ? item.sales.reduce((sum, s) => sum + s.quantity, 0)
          : item.soldQuantity || 0;
      const remainingQty = Math.max(0, totalQty - alreadySold);

      if (remainingQty <= 0 || item.status === ResaleStatus.SOLD) {
        throw new BadRequestException(
          'Todas las unidades de este producto ya fueron vendidas.',
        );
      }

      const qtyToSell = dto.quantity ?? 1;
      if (qtyToSell < 1 || qtyToSell > remainingQty) {
        throw new BadRequestException(
          `Solo quedan ${remainingQty} unidad(es) disponibles en stock para vender.`,
        );
      }

      // Validate all accounts used (receive, pay extra, delivery)
      for (const accId of neededAccIds) {
        const acc = accMap.get(accId);
        if (!acc) {
          throw new NotFoundException('Una de las cuentas seleccionadas no existe.');
        }
        if (acc.isArchived) {
          throw new BadRequestException(
            `No puedes operar con la cuenta archivada "${acc.name}".`,
          );
        }
        if (acc.currency !== item.currency) {
          throw new BadRequestException(
            `El producto está en ${item.currency}, pero "${acc.name}" está en ${acc.currency}. Usa cuentas de la misma moneda.`,
          );
        }
      }

      const deliveryAmount = dto.deliveryCost
        ? new Prisma.Decimal(dto.deliveryCost.amount)
        : new Prisma.Decimal(0);

      // Compute single atomic net balance delta per account
      const netDeltaByAccount = new Map<string, Prisma.Decimal>();
      for (const split of saleSplits) {
        const prev =
          netDeltaByAccount.get(split.accountId) ?? new Prisma.Decimal(0);
        netDeltaByAccount.set(split.accountId, prev.add(split.amount));
      }
      for (const split of cashPaidSplits) {
        const prev =
          netDeltaByAccount.get(split.accountId) ?? new Prisma.Decimal(0);
        netDeltaByAccount.set(split.accountId, prev.sub(split.amount));
      }
      if (dto.deliveryCost && deliveryAmount.gt(0)) {
        const prev =
          netDeltaByAccount.get(dto.deliveryCost.accountId) ??
          new Prisma.Decimal(0);
        netDeltaByAccount.set(
          dto.deliveryCost.accountId,
          prev.sub(deliveryAmount),
        );
      }

      for (const [accId, netDelta] of netDeltaByAccount.entries()) {
        if (netDelta.lt(0)) {
          const acc = accMap.get(accId)!;
          const projected = acc.currentBalance.add(netDelta);
          if (acc.type !== AccountType.CREDIT_CARD && projected.lt(0)) {
            throw new BadRequestException(
              `Saldo insuficiente en "${acc.name}". Necesitas ${toNumber(netDelta.abs())} ${acc.currency} y tienes ${toNumber(acc.currentBalance)} ${acc.currency}.`,
            );
          }
        }
      }

      for (const [accId, netDelta] of netDeltaByAccount.entries()) {
        if (netDelta.eq(0)) continue;
        await tx.account.update({
          where: { id: accId },
          data: { currentBalance: { increment: netDelta } },
        });
      }

      const qtyTag = totalQty > 1 ? ` (${qtyToSell}x)` : '';
      const prevDeliveryCosts = round2(
        item.sales.reduce((sum, s) => sum + toNumber(s.deliveryCost), 0),
      );
      const lotExtraCosts = round2(
        Math.max(0, toNumber(item.extraCostsTotal) - prevDeliveryCosts),
      );
      const lotBaseCost = round2(toNumber(item.purchasePrice) + lotExtraCosts);
      const prevAllocated = round2(
        item.sales.reduce((sum, s) => sum + toNumber(s.allocatedCost), 0),
      );
      const allocatedCost =
        alreadySold + qtyToSell >= totalQty
          ? round2(Math.max(0, lotBaseCost - prevAllocated))
          : round2((lotBaseCost * qtyToSell) / totalQty);
      const netProfit = round2(
        toNumber(salePrice) - toNumber(deliveryAmount) - allocatedCost,
      );

      let deliveryTxId: string | null = null;
      if (dto.deliveryCost && deliveryAmount.gt(0)) {
        const deliveryTx = await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.RESALE_EXTRA_COST,
            scope: TransactionScope.RESALE,
            amount: deliveryAmount,
            currency: item.currency,
            accountId: dto.deliveryCost.accountId,
            resaleItemId: item.id,
            description: `${dto.deliveryCost.description?.trim() || 'Pasajes entrega'} (${item.name})`,
            date: saleDate,
          },
        });
        deliveryTxId = deliveryTx.id;
        await tx.resaleItem.update({
          where: { id: item.id },
          data: { extraCostsTotal: { increment: deliveryAmount } },
        });
      }

      // If trade-in included, create the received product directly into stock!
      let createdTradeInItem: { id: string; name: string } | null = null;
      if (hasTradeIn && dto.tradeIn) {
        const tradeInCleanName = dto.tradeIn.name.trim();
        const tradeInNotes = [
          dto.tradeIn.notes?.trim() || null,
          dto.buyerName?.trim()
            ? `Permuta con ${dto.buyerName.trim()}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ');

        const created = await tx.resaleItem.create({
          data: {
            userId,
            name: tradeInCleanName,
            source: `Permuta por ${item.name}`,
            status: dto.tradeIn.status ?? ResaleStatus.IN_STOCK,
            currency: item.currency,
            quantity: dto.tradeIn.quantity ?? 1,
            soldQuantity: 0,
            purchasePrice: tradeInValue,
            purchaseDate: saleDate,
            extraCostsTotal: new Prisma.Decimal(0),
            imageUrl: dto.tradeIn.imageUrl?.trim() || null,
            notes: tradeInNotes || 'Recibido en parte de pago (permuta)',
          },
          select: { id: true, name: true },
        });
        createdTradeInItem = created;
      }

      // Create ResaleSale linking both original item & tradeInItem (if any)
      const createdSale = await tx.resaleSale.create({
        data: {
          userId,
          resaleItemId: item.id,
          quantity: qtyToSell,
          salePrice,
          deliveryCost: deliveryAmount,
          allocatedCost: new Prisma.Decimal(allocatedCost),
          netProfit: new Prisma.Decimal(netProfit),
          tradeInValue,
          cashPaidExtra,
          tradeInItemId: createdTradeInItem?.id ?? null,
          currency: item.currency,
          saleAccountId: primarySaleAccountId,
          saleTransactionId: null,
          deliveryTransactionId: deliveryTxId,
          buyerName: dto.buyerName?.trim() || null,
          notes: dto.notes?.trim() || null,
          saleDate,
        },
      });

      const isSplitSale = saleSplits.length > 1;
      const baseNoteParts = [
        createdTradeInItem
          ? `Permuta + equipo recibido: ${createdTradeInItem.name} (${toNumber(tradeInValue)} ${item.currency === Currency.USD ? 'USD' : 'Bs'})`
          : null,
        isSplitSale ? `Cobro dividido (${saleSplits.length} cuentas)` : null,
        dto.buyerName?.trim() ? `Comprador: ${dto.buyerName.trim()}` : null,
        dto.notes?.trim() || null,
      ].filter(Boolean);

      let primarySaleTxId: string | null = null;
      for (let i = 0; i < saleSplits.length; i += 1) {
        const split = saleSplits[i];
        const saleTx = await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.RESALE_SALE,
            scope: TransactionScope.RESALE,
            amount: split.amount,
            currency: item.currency,
            accountId: split.accountId,
            resaleItemId: item.id,
            resaleSaleId: createdSale.id,
            description: createdTradeInItem
              ? `Permuta (dinero recibido): ${item.name}${qtyTag}`
              : `Venta: ${item.name}${qtyTag}`,
            notes: baseNoteParts.join(' · ') || null,
            date: saleDate,
          },
        });
        if (i === 0) primarySaleTxId = saleTx.id;
      }

      if (primarySaleTxId) {
        await tx.resaleSale.update({
          where: { id: createdSale.id },
          data: { saleTransactionId: primarySaleTxId },
        });
      }

      // If reverse trade-in (you paid extra cash out of pocket), record RESALE_PURCHASE on the received item
      if (createdTradeInItem && cashPaidSplits.length > 0) {
        const paidNote = [
          cashPaidSplits.length > 1
            ? `Aumento dividido (${cashPaidSplits.length} cuentas)`
            : null,
          dto.buyerName?.trim() ? `Con: ${dto.buyerName.trim()}` : null,
          dto.notes?.trim() || null,
        ]
          .filter(Boolean)
          .join(' · ');

        for (const split of cashPaidSplits) {
          await tx.transaction.create({
            data: {
              userId,
              type: TransactionType.RESALE_PURCHASE,
              scope: TransactionScope.RESALE,
              amount: split.amount,
              currency: item.currency,
              accountId: split.accountId,
              resaleItemId: createdTradeInItem.id,
              resaleSaleId: createdSale.id,
              description: `Aumento permuta: ${createdTradeInItem.name} (por ${item.name})`,
              notes: paidNote || null,
              date: saleDate,
            },
          });
        }
      }

      const recalculated = await this.recalculateLotFinancials(tx, item.id);
      return this.formatItem(recalculated);
    }, TX_OPTIONS);
  }

  async revertSaleById(userId: string, itemId: string, saleId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      const sale = await tx.resaleSale.findFirst({
        where: { id: saleId, resaleItemId: itemId, userId },
      });
      if (!sale) {
        throw new NotFoundException('Registro de venta no encontrado.');
      }

      // If this sale included a trade-in item, verify it hasn't been sold yet!
      let tradeInItemToRemove: {
        id: string;
        name: string;
        transactions: Array<{
          id: string;
          type: TransactionType;
          accountId: string;
          amount: Prisma.Decimal;
        }>;
      } | null = null;

      if (sale.tradeInItemId) {
        const ti = await tx.resaleItem.findFirst({
          where: { id: sale.tradeInItemId, userId },
          include: {
            sales: { select: { id: true } },
            transactions: {
              select: { id: true, type: true, accountId: true, amount: true },
            },
          },
        });
        if (ti) {
          if (ti.soldQuantity > 0 || ti.sales.length > 0) {
            throw new BadRequestException(
              `No puedes revertir esta permuta porque el producto recibido ("${ti.name}") ya tiene ventas registradas. Revierte primero la venta de "${ti.name}".`,
            );
          }
          tradeInItemToRemove = ti;
        }
      }

      // Fetch ALL transactions linked to this sale (single/split RESALE_SALE + any reverse trade-in RESALE_PURCHASE)
      const linkedSaleTxs = await tx.transaction.findMany({
        where: {
          userId,
          OR: [
            { resaleSaleId: sale.id },
            ...(sale.saleTransactionId ? [{ id: sale.saleTransactionId }] : []),
          ],
        },
      });

      const txIdsToDelete = new Set<string>(linkedSaleTxs.map((t) => t.id));

      // Calculate exact net account deltas before mutating
      const deltaByAccount = new Map<string, Prisma.Decimal>();

      for (const linkedTx of linkedSaleTxs) {
        const prev = deltaByAccount.get(linkedTx.accountId) ?? new Prisma.Decimal(0);
        if (linkedTx.type === TransactionType.RESALE_SALE) {
          deltaByAccount.set(linkedTx.accountId, prev.sub(linkedTx.amount));
        } else {
          // RESALE_PURCHASE (cashPaidExtra in reverse trade-in) -> refund back to account
          deltaByAccount.set(linkedTx.accountId, prev.add(linkedTx.amount));
        }
      }

      // Also reverse any extra costs added later to the trade-in item before deleting it
      if (tradeInItemToRemove) {
        for (const tiTx of tradeInItemToRemove.transactions) {
          if (txIdsToDelete.has(tiTx.id)) continue;
          txIdsToDelete.add(tiTx.id);
          const prev = deltaByAccount.get(tiTx.accountId) ?? new Prisma.Decimal(0);
          if (tiTx.type === TransactionType.RESALE_SALE) {
            deltaByAccount.set(tiTx.accountId, prev.sub(tiTx.amount));
          } else {
            deltaByAccount.set(tiTx.accountId, prev.add(tiTx.amount));
          }
        }
      }

      let deliveryTxToDelete: { id: string; amount: Prisma.Decimal } | null = null;
      if (sale.deliveryTransactionId) {
        const delivTx = await tx.transaction.findFirst({
          where: { id: sale.deliveryTransactionId, userId },
        });
        if (delivTx) {
          deliveryTxToDelete = { id: delivTx.id, amount: delivTx.amount };
          if (!txIdsToDelete.has(delivTx.id)) {
            const prev =
              deltaByAccount.get(delivTx.accountId) ?? new Prisma.Decimal(0);
            deltaByAccount.set(delivTx.accountId, prev.add(delivTx.amount));
          }
        }
      }

      // Check sufficient balances across ALL involved accounts
      for (const [accId, delta] of deltaByAccount.entries()) {
        const acc = await tx.account.findFirst({ where: { id: accId, userId } });
        if (!acc) continue;
        const nextBalance = acc.currentBalance.add(delta);
        if (acc.type !== AccountType.CREDIT_CARD && nextBalance.lt(0)) {
          throw new BadRequestException(
            `No se puede revertir esta venta porque "${acc.name}" no tiene suficiente saldo (${toNumber(acc.currentBalance)} ${acc.currency}).`,
          );
        }
        await tx.account.update({
          where: { id: acc.id },
          data: { currentBalance: nextBalance },
        });
      }

      // Delete the ResaleSale first, then ALL linked transactions & trade-in stock item
      await tx.resaleSale.delete({ where: { id: sale.id } });

      if (txIdsToDelete.size > 0) {
        await tx.transaction.deleteMany({
          where: { id: { in: Array.from(txIdsToDelete) }, userId },
        });
      }

      if (tradeInItemToRemove) {
        await tx.resaleItem
          .delete({ where: { id: tradeInItemToRemove.id } })
          .catch(() => {});
      }

      if (deliveryTxToDelete) {
        await tx.transaction
          .delete({ where: { id: deliveryTxToDelete.id } })
          .catch(() => {});
        const nextExtra = Prisma.Decimal.max(
          new Prisma.Decimal(0),
          item.extraCostsTotal.sub(deliveryTxToDelete.amount),
        );
        await tx.resaleItem.update({
          where: { id: item.id },
          data: { extraCostsTotal: nextExtra },
        });
      }

      const recalculated = await this.recalculateLotFinancials(tx, item.id);
      return this.formatItem(recalculated);
    }, TX_OPTIONS);
  }

  async revertSale(userId: string, itemId: string) {
    const latestSale = await this.prisma.resaleSale.findFirst({
      where: { resaleItemId: itemId, userId },
      orderBy: [{ saleDate: 'desc' }, { createdAt: 'desc' }],
    });

    if (latestSale) {
      return this.revertSaleById(userId, itemId, latestSale.id);
    }

    // Legacy fallback if an old SOLD item has no resale_sales row
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }
      if (item.status !== ResaleStatus.SOLD) {
        throw new BadRequestException('Este producto no tiene ventas registradas.');
      }

      const saleTx = await tx.transaction.findFirst({
        where: {
          userId,
          resaleItemId: itemId,
          type: TransactionType.RESALE_SALE,
        },
        orderBy: { date: 'desc' },
      });

      if (saleTx) {
        const saleAccount = await tx.account.findFirst({
          where: { id: saleTx.accountId, userId },
        });
        if (saleAccount) {
          if (
            saleAccount.type !== AccountType.CREDIT_CARD &&
            saleAccount.currentBalance.lt(saleTx.amount)
          ) {
            throw new BadRequestException(
              `No se puede revertir la venta porque "${saleAccount.name}" no tiene suficiente saldo (${toNumber(saleAccount.currentBalance)} ${saleAccount.currency}).`,
            );
          }
          await tx.account.update({
            where: { id: saleAccount.id },
            data: { currentBalance: { decrement: saleTx.amount } },
          });
        }
        await tx.transaction.delete({ where: { id: saleTx.id } });
      }

      const updated = await tx.resaleItem.update({
        where: { id: item.id },
        data: {
          status: ResaleStatus.IN_STOCK,
          soldQuantity: 0,
          salePrice: null,
          saleDate: null,
          netProfit: null,
          buyerName: null,
        },
        include: RESALE_ITEM_INCLUDE,
      });

      return this.formatItem(updated);
    }, TX_OPTIONS);
  }

  async remove(userId: string, itemId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
        include: {
          transactions: true,
          sales: { select: { id: true, tradeInItemId: true } },
        },
      });
      if (!item) {
        throw new NotFoundException('Producto no encontrado.');
      }

      // Guard 1: Block direct delete if this item was received via a trade-in still linked to a parent sale
      const parentTradeInSale = await tx.resaleSale.findFirst({
        where: { tradeInItemId: item.id, userId },
        include: { resaleItem: { select: { name: true } } },
      });
      if (parentTradeInSale) {
        throw new BadRequestException(
          `Este producto ingresó por permuta al vender "${parentTradeInSale.resaleItem.name}". Si deseas anularlo sin descuadrar tus saldos, revierte esa venta desde la ficha de "${parentTradeInSale.resaleItem.name}".`,
        );
      }

      // Guard 2: Block direct delete if this item has a sale with a trade-in item linked
      if (item.sales.some((s) => Boolean(s.tradeInItemId))) {
        throw new BadRequestException(
          'Este producto tiene una permuta registrada. Revierte primero la venta desde "Ver ficha" para deshacer la permuta de forma segura.',
        );
      }

      const deltaByAccount = new Map<string, Prisma.Decimal>();
      for (const linkedTx of item.transactions) {
        const prev = deltaByAccount.get(linkedTx.accountId) ?? new Prisma.Decimal(0);
        if (linkedTx.type === TransactionType.RESALE_SALE) {
          deltaByAccount.set(linkedTx.accountId, prev.sub(linkedTx.amount));
        } else {
          deltaByAccount.set(linkedTx.accountId, prev.add(linkedTx.amount));
        }
      }

      for (const [accId, delta] of deltaByAccount.entries()) {
        const acc = await tx.account.findFirst({ where: { id: accId, userId } });
        if (!acc) continue;
        const nextBalance = acc.currentBalance.add(delta);
        if (acc.type !== AccountType.CREDIT_CARD && nextBalance.lt(0)) {
          throw new BadRequestException(
            `No se puede eliminar este producto vendido porque "${acc.name}" quedaría con saldo negativo. Revierte las ventas primero.`,
          );
        }
        await tx.account.update({
          where: { id: acc.id },
          data: { currentBalance: nextBalance },
        });
      }

      await tx.resaleSale.deleteMany({
        where: { userId, resaleItemId: item.id },
      });

      await tx.transaction.deleteMany({
        where: { userId, resaleItemId: item.id },
      });

      await tx.resaleItem.delete({ where: { id: item.id } });
      return { deleted: true, id: item.id, imageUrl: item.imageUrl };
    }, TX_OPTIONS);
  }
}
