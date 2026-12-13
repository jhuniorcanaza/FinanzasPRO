import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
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

function daysBetween(start: Date, end: Date): number {
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

@Injectable()
export class ResaleService {
  constructor(private readonly prisma: PrismaService) {}

  private formatItem(
    item: Prisma.ResaleItemGetPayload<{
      include: {
        transactions: {
          include: {
            account: {
              select: { id: true; name: true; currency: true; color: true };
            };
          };
        };
      };
    }>,
  ) {
    const purchasePrice = toNumber(item.purchasePrice);
    const extraCostsTotal = toNumber(item.extraCostsTotal);
    const totalInvested = Number((purchasePrice + extraCostsTotal).toFixed(2));
    const salePrice =
      item.salePrice !== null ? toNumber(item.salePrice) : null;
    const netProfit =
      item.netProfit !== null ? toNumber(item.netProfit) : null;
    const roiPercent =
      netProfit !== null && totalInvested > 0
        ? Number(((netProfit / totalInvested) * 100).toFixed(1))
        : null;

    const endDate = item.saleDate ?? new Date();
    const daysInStock = daysBetween(item.purchaseDate, endDate);

    return {
      id: item.id,
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      source: item.source,
      status: item.status,
      currency: item.currency,
      purchasePrice,
      purchaseDate: item.purchaseDate,
      extraCostsTotal,
      totalInvested,
      salePrice,
      saleDate: item.saleDate,
      netProfit,
      roiPercent,
      daysInStock,
      buyerName: item.buyerName,
      notes: item.notes,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      transactions: item.transactions
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .map((tx) => ({
          id: tx.id,
          type: tx.type,
          amount: toNumber(tx.amount),
          currency: tx.currency,
          description: tx.description,
          notes: tx.notes,
          date: tx.date,
          account: tx.account,
        })),
    };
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

    // Fetch all items in selected currency for exact summary KPIs
    const allItems = await this.prisma.resaleItem.findMany({
      where: {
        userId,
        currency,
      },
      include: {
        transactions: {
          include: {
            account: {
              select: { id: true, name: true, currency: true, color: true },
            },
          },
        },
      },
      orderBy: [{ status: 'asc' }, { purchaseDate: 'desc' }],
    });

    const { startOfToday, startOfWeek, startOfMonth } =
      getTimeZoneBoundaries(timeZone);

    let activeItemsCount = 0;
    let soldItemsCount = 0;
    let capitalInStock = 0;
    let profitToday = 0;
    let profitThisWeek = 0;
    let profitThisMonth = 0;
    let profitAllTime = 0;
    let revenueThisMonth = 0;
    let totalInvestedSold = 0;

    for (const item of allItems) {
      const invested = toNumber(item.purchasePrice) + toNumber(item.extraCostsTotal);
      if (item.status === ResaleStatus.SOLD) {
        soldItemsCount += 1;
        const profit = toNumber(item.netProfit);
        const sale = toNumber(item.salePrice);
        profitAllTime += profit;
        totalInvestedSold += invested;

        const soldAt = item.saleDate ?? item.updatedAt;
        if (soldAt >= startOfToday) profitToday += profit;
        if (soldAt >= startOfWeek) profitThisWeek += profit;
        if (soldAt >= startOfMonth) {
          profitThisMonth += profit;
          revenueThisMonth += sale;
        }
      } else {
        activeItemsCount += 1;
        capitalInStock += invested;
      }
    }

    const averageRoiPercent =
      totalInvestedSold > 0
        ? Number(((profitAllTime / totalInvestedSold) * 100).toFixed(1))
        : 0;

    const searchLower = query.search?.trim().toLowerCase() ?? '';
    const filtered = allItems.filter((item) => {
      if (query.status === 'ACTIVE' && item.status === ResaleStatus.SOLD) {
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
        const hay = [item.name, item.source, item.buyerName, item.notes]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    return {
      items: filtered.map((item) => this.formatItem(item)),
      summary: {
        currency,
        activeItemsCount,
        soldItemsCount,
        capitalInStock: Number(capitalInStock.toFixed(2)),
        profitToday: Number(profitToday.toFixed(2)),
        profitThisWeek: Number(profitThisWeek.toFixed(2)),
        profitThisMonth: Number(profitThisMonth.toFixed(2)),
        profitAllTime: Number(profitAllTime.toFixed(2)),
        revenueThisMonth: Number(revenueThisMonth.toFixed(2)),
        averageRoiPercent,
      },
    };
  }

  async findOne(userId: string, id: string) {
    const item = await this.prisma.resaleItem.findFirst({
      where: { id, userId },
      include: {
        transactions: {
          include: {
            account: {
              select: { id: true, name: true, currency: true, color: true },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Equipo no encontrado en tu inventario.');
    }

    return this.formatItem(item);
  }

  async create(userId: string, dto: CreateResaleItemDto) {
    const purchasePrice = new Prisma.Decimal(dto.purchasePrice);
    const purchaseDate = dto.purchaseDate
      ? new Date(dto.purchaseDate)
      : new Date();
    const initialExtras = dto.initialExtraCosts ?? [];

    return this.prisma.$transaction(async (tx) => {
      const uniqueAccountIds = Array.from(
        new Set([
          dto.purchaseAccountId,
          ...initialExtras.map((e) => e.accountId),
        ]),
      );

      const accounts = await tx.account.findMany({
        where: { userId, id: { in: uniqueAccountIds } },
      });

      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      const purchaseAccount = accountMap.get(dto.purchaseAccountId);

      if (!purchaseAccount) {
        throw new NotFoundException('La cuenta de compra no existe.');
      }
      if (purchaseAccount.isArchived) {
        throw new BadRequestException(
          `La cuenta "${purchaseAccount.name}" está archivada.`,
        );
      }

      const itemCurrency = purchaseAccount.currency;

      // Aggregate total required debit per account
      const debitByAccount = new Map<string, Prisma.Decimal>();
      debitByAccount.set(purchaseAccount.id, purchasePrice);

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
            `La cuenta "${extraAcc.name}" está en ${extraAcc.currency}, pero el equipo se registra en ${itemCurrency}. Usa cuentas en la misma moneda.`,
          );
        }
        const extraAmt = new Prisma.Decimal(extra.amount);
        extraCostsTotal = extraCostsTotal.add(extraAmt);
        const prev = debitByAccount.get(extraAcc.id) ?? new Prisma.Decimal(0);
        debitByAccount.set(extraAcc.id, prev.add(extraAmt));
      }

      // Check sufficient balances on all debited accounts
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

      // Apply atomic balance deductions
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
          purchasePrice,
          purchaseDate,
          extraCostsTotal,
          notes: dto.notes?.trim() || null,
        },
      });

      // Purchase transaction (scope = RESALE so it does NOT pollute personal expenses!)
      await tx.transaction.create({
        data: {
          userId,
          type: TransactionType.RESALE_PURCHASE,
          scope: TransactionScope.RESALE,
          amount: purchasePrice,
          currency: itemCurrency,
          accountId: purchaseAccount.id,
          resaleItemId: item.id,
          description: `Compra inventario: ${cleanName}`,
          notes: dto.source?.trim() || null,
          date: purchaseDate,
        },
      });

      // Initial extra costs transactions (e.g. pasajes en Efectivo)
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
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(fullItem);
    });
  }

  async update(userId: string, id: string, dto: UpdateResaleItemDto) {
    const item = await this.prisma.resaleItem.findFirst({
      where: { id, userId },
    });

    if (!item) {
      throw new NotFoundException('Equipo no encontrado.');
    }

    if (item.status === ResaleStatus.SOLD && dto.status) {
      throw new BadRequestException(
        'Este equipo ya figura como vendido. Si quieres cambiarlo a stock, usa "Revertir venta".',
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
      },
      include: {
        transactions: {
          include: {
            account: {
              select: { id: true, name: true, currency: true, color: true },
            },
          },
        },
      },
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
        throw new NotFoundException('Equipo no encontrado.');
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
          `El equipo está en ${item.currency} pero la cuenta "${account.name}" está en ${account.currency}.`,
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

      const newExtraTotal = item.extraCostsTotal.add(amount);
      const recalculatedProfit =
        item.status === ResaleStatus.SOLD && item.salePrice !== null
          ? item.salePrice.sub(item.purchasePrice.add(newExtraTotal))
          : item.netProfit;

      const updated = await tx.resaleItem.update({
        where: { id: item.id },
        data: {
          extraCostsTotal: newExtraTotal,
          netProfit: recalculatedProfit,
        },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(updated);
    });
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
        throw new NotFoundException('Equipo no encontrado.');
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
          'Solo puedes vincular un gasto personal que aún no pertenezca a ningún equipo.',
        );
      }
      if (existingTx.currency !== item.currency) {
        throw new BadRequestException(
          `El gasto está en ${existingTx.currency} pero el equipo está en ${item.currency}.`,
        );
      }

      // Reclassify without touching account balance (already deducted!)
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

      const newExtraTotal = item.extraCostsTotal.add(existingTx.amount);
      const recalculatedProfit =
        item.status === ResaleStatus.SOLD && item.salePrice !== null
          ? item.salePrice.sub(item.purchasePrice.add(newExtraTotal))
          : item.netProfit;

      const updated = await tx.resaleItem.update({
        where: { id: item.id },
        data: {
          extraCostsTotal: newExtraTotal,
          netProfit: recalculatedProfit,
        },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(updated);
    });
  }

  async removeExtraCost(userId: string, itemId: string, transactionId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Equipo no encontrado.');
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

      await tx.account.update({
        where: { id: costTx.accountId },
        data: { currentBalance: { increment: costTx.amount } },
      });

      await tx.transaction.delete({ where: { id: costTx.id } });

      const newExtraTotal = Prisma.Decimal.max(
        new Prisma.Decimal(0),
        item.extraCostsTotal.sub(costTx.amount),
      );
      const recalculatedProfit =
        item.status === ResaleStatus.SOLD && item.salePrice !== null
          ? item.salePrice.sub(item.purchasePrice.add(newExtraTotal))
          : item.netProfit;

      const updated = await tx.resaleItem.update({
        where: { id: item.id },
        data: {
          extraCostsTotal: newExtraTotal,
          netProfit: recalculatedProfit,
        },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(updated);
    });
  }

  async sell(userId: string, itemId: string, dto: SellResaleItemDto) {
    const salePrice = new Prisma.Decimal(dto.salePrice);
    const saleDate = dto.saleDate ? new Date(dto.saleDate) : new Date();

    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Equipo no encontrado.');
      }
      if (item.status === ResaleStatus.SOLD) {
        throw new BadRequestException('Este equipo ya fue vendido.');
      }

      const saleAccount = await tx.account.findFirst({
        where: { id: dto.saleAccountId, userId },
      });
      if (!saleAccount) {
        throw new NotFoundException('La cuenta donde entra el pago no existe.');
      }
      if (saleAccount.isArchived) {
        throw new BadRequestException('No puedes cobrar en una cuenta archivada.');
      }
      if (saleAccount.currency !== item.currency) {
        throw new BadRequestException(
          `El equipo se compró en ${item.currency}, pero "${saleAccount.name}" está en ${saleAccount.currency}.`,
        );
      }

      let deliveryAmount = new Prisma.Decimal(0);
      if (dto.deliveryCost) {
        deliveryAmount = new Prisma.Decimal(dto.deliveryCost.amount);
        const deliveryAcc = await tx.account.findFirst({
          where: { id: dto.deliveryCost.accountId, userId },
        });
        if (!deliveryAcc) {
          throw new NotFoundException('La cuenta del gasto de entrega no existe.');
        }
        if (deliveryAcc.isArchived) {
          throw new BadRequestException(
            'La cuenta del gasto de entrega está archivada.',
          );
        }
        if (deliveryAcc.currency !== item.currency) {
          throw new BadRequestException(
            `La cuenta del gasto de entrega debe estar en ${item.currency}.`,
          );
        }

        const effectiveBalance =
          deliveryAcc.id === saleAccount.id
            ? deliveryAcc.currentBalance.add(salePrice)
            : deliveryAcc.currentBalance;

        if (
          deliveryAcc.type !== AccountType.CREDIT_CARD &&
          effectiveBalance.lt(deliveryAmount)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${deliveryAcc.name}" para el costo de entrega.`,
          );
        }

        await tx.account.update({
          where: { id: deliveryAcc.id },
          data: { currentBalance: { decrement: deliveryAmount } },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.RESALE_EXTRA_COST,
            scope: TransactionScope.RESALE,
            amount: deliveryAmount,
            currency: item.currency,
            accountId: deliveryAcc.id,
            resaleItemId: item.id,
            description: `${dto.deliveryCost.description?.trim() || 'Pasajes entrega'} (${item.name})`,
            date: saleDate,
          },
        });
      }

      await tx.account.update({
        where: { id: saleAccount.id },
        data: { currentBalance: { increment: salePrice } },
      });

      const finalExtraCosts = item.extraCostsTotal.add(deliveryAmount);
      const totalInvested = item.purchasePrice.add(finalExtraCosts);
      const netProfit = salePrice.sub(totalInvested);

      await tx.transaction.create({
        data: {
          userId,
          type: TransactionType.RESALE_SALE,
          scope: TransactionScope.RESALE,
          amount: salePrice,
          currency: item.currency,
          accountId: saleAccount.id,
          resaleItemId: item.id,
          description: `Venta inventario: ${item.name}`,
          notes:
            [
              dto.buyerName?.trim() ? `Comprador: ${dto.buyerName.trim()}` : null,
              dto.notes?.trim() || null,
            ]
              .filter(Boolean)
              .join(' · ') || null,
          date: saleDate,
        },
      });

      const updated = await tx.resaleItem.update({
        where: { id: item.id },
        data: {
          status: ResaleStatus.SOLD,
          extraCostsTotal: finalExtraCosts,
          salePrice,
          saleDate,
          netProfit,
          buyerName: dto.buyerName?.trim() || null,
          ...(dto.notes?.trim() ? { notes: dto.notes.trim() } : {}),
        },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(updated);
    });
  }

  async revertSale(userId: string, itemId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
      });
      if (!item) {
        throw new NotFoundException('Equipo no encontrado.');
      }
      if (item.status !== ResaleStatus.SOLD) {
        throw new BadRequestException('Este equipo no está marcado como vendido.');
      }

      const saleTx = await tx.transaction.findFirst({
        where: {
          userId,
          resaleItemId: itemId,
          type: TransactionType.RESALE_SALE,
        },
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
          salePrice: null,
          saleDate: null,
          netProfit: null,
          buyerName: null,
        },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
      });

      return this.formatItem(updated);
    });
  }

  async remove(userId: string, itemId: string) {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.resaleItem.findFirst({
        where: { id: itemId, userId },
        include: { transactions: true },
      });
      if (!item) {
        throw new NotFoundException('Equipo no encontrado.');
      }

      // Compute exact reversal delta per account
      const deltaByAccount = new Map<string, Prisma.Decimal>();
      for (const linkedTx of item.transactions) {
        const prev = deltaByAccount.get(linkedTx.accountId) ?? new Prisma.Decimal(0);
        if (linkedTx.type === TransactionType.RESALE_SALE) {
          // Reverting a sale removes money from the account
          deltaByAccount.set(linkedTx.accountId, prev.sub(linkedTx.amount));
        } else {
          // Reverting a purchase or extra cost refunds money to the account
          deltaByAccount.set(linkedTx.accountId, prev.add(linkedTx.amount));
        }
      }

      for (const [accId, delta] of deltaByAccount.entries()) {
        const acc = await tx.account.findFirst({ where: { id: accId, userId } });
        if (!acc) continue;
        const nextBalance = acc.currentBalance.add(delta);
        if (acc.type !== AccountType.CREDIT_CARD && nextBalance.lt(0)) {
          throw new BadRequestException(
            `No se puede eliminar este equipo vendido porque "${acc.name}" quedaría con saldo negativo. Revierte o ajusta primero.`,
          );
        }
        await tx.account.update({
          where: { id: acc.id },
          data: { currentBalance: nextBalance },
        });
      }

      await tx.transaction.deleteMany({
        where: { userId, resaleItemId: item.id },
      });

      await tx.resaleItem.delete({ where: { id: item.id } });
      return { deleted: true, id: item.id, imageUrl: item.imageUrl };
    });
  }
}
