import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  CategoryType,
  Currency,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatLocalDateKey,
  getTimeZoneBoundaries,
} from '../../common/utils/timezone.util';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import {
  PeriodFilter,
  QueryTransactionsDto,
} from './dto/query-transactions.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

const TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 20_000,
};

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function sanitizeReceiptPath(
  userId: string,
  raw?: string | null,
): string | null {
  if (!raw) return null;
  const segments = raw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.length > 3) {
    throw new BadRequestException('Puedes adjuntar como máximo 3 archivos.');
  }
  // Security: disallow traversal or cross-user paths; receipts must live under <userId>/
  for (const seg of segments) {
    if (seg.includes('..') || !seg.startsWith(`${userId}/`)) {
      throw new BadRequestException('Ruta de comprobante inválida.');
    }
  }
  return segments.join('|');
}

function resolveDateRange(
  period: PeriodFilter = 'month',
  startDate?: string,
  endDate?: string,
  timeZone?: string,
): { gte?: Date; lte?: Date } | undefined {
  if (period === 'all') {
    return undefined;
  }

  if (period === 'custom') {
    const range: { gte?: Date; lte?: Date } = {};
    if (startDate) {
      const normalizedStart = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
        ? `${startDate}T00:00:00.000Z`
        : startDate;
      range.gte = new Date(normalizedStart);
    }
    if (endDate) {
      const normalizedEnd = /^\d{4}-\d{2}-\d{2}$/.test(endDate)
        ? `${endDate}T23:59:59.999Z`
        : endDate;
      range.lte = new Date(normalizedEnd);
    }
    return Object.keys(range).length > 0 ? range : undefined;
  }

  const tz = getTimeZoneBoundaries(timeZone);

  if (period === 'today') {
    return { gte: tz.startOfToday, lte: tz.endOfToday };
  }

  if (period === 'week') {
    return { gte: tz.startOfWeek, lte: tz.endOfToday };
  }

  return { gte: tz.startOfMonth, lte: tz.endOfMonth };
}

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    userId: string,
    query: QueryTransactionsDto,
    timeZone?: string,
  ) {
    const period = query.period ?? 'month';
    const dateRange = resolveDateRange(
      period,
      query.startDate,
      query.endDate,
      timeZone,
    );
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.TransactionWhereInput = {
      userId,
      ...(dateRange ? { date: dateRange } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.scope && query.scope !== 'ALL' ? { scope: query.scope } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
      ...(query.accountId
        ? {
            OR: [
              { accountId: query.accountId },
              { destinationAccountId: query.accountId },
            ],
          }
        : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              {
                description: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                notes: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [items, total, summaryRows] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include: {
          account: {
            select: { id: true, name: true, currency: true, color: true, type: true },
          },
          destinationAccount: {
            select: { id: true, name: true, currency: true, color: true, type: true },
          },
          category: {
            select: { id: true, name: true, color: true, icon: true, type: true },
          },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.groupBy({
        by: ['type', 'currency', 'scope'],
        where,
        _sum: { amount: true },
      }),
    ]);

    const incomeByCurrency: Record<Currency, number> = { BOB: 0, USD: 0 };
    const expenseByCurrency: Record<Currency, number> = { BOB: 0, USD: 0 };

    for (const row of summaryRows) {
      if (
        row.scope === TransactionScope.ADJUSTMENT ||
        row.scope === TransactionScope.TRANSFER
      ) {
        continue;
      }
      const sum = toNumber(row._sum.amount);
      if (
        row.type === TransactionType.INCOME ||
        row.type === TransactionType.RESALE_SALE
      ) {
        incomeByCurrency[row.currency] = Number(
          (incomeByCurrency[row.currency] + sum).toFixed(2),
        );
      } else if (
        row.type === TransactionType.EXPENSE ||
        row.type === TransactionType.RESALE_PURCHASE ||
        row.type === TransactionType.RESALE_EXTRA_COST
      ) {
        expenseByCurrency[row.currency] = Number(
          (expenseByCurrency[row.currency] + sum).toFixed(2),
        );
      }
    }

    const netByCurrency: Record<Currency, number> = {
      BOB: Number((incomeByCurrency.BOB - expenseByCurrency.BOB).toFixed(2)),
      USD: Number((incomeByCurrency.USD - expenseByCurrency.USD).toFixed(2)),
    };

    return {
      items: items.map((tx) => ({
        id: tx.id,
        type: tx.type,
        scope: tx.scope,
        amount: toNumber(tx.amount),
        destinationAmount:
          tx.destinationAmount !== null ? toNumber(tx.destinationAmount) : null,
        currency: tx.currency,
        description: tx.description,
        notes: tx.notes,
        receiptUrl: tx.receiptUrl,
        date: tx.date,
        accountId: tx.accountId,
        destinationAccountId: tx.destinationAccountId,
        categoryId: tx.categoryId,
        resaleItemId: tx.resaleItemId,
        goalId: tx.goalId,
        account: tx.account,
        destinationAccount: tx.destinationAccount,
        category: tx.category,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      summary: {
        count: total,
        incomeByCurrency,
        expenseByCurrency,
        netByCurrency,
      },
    };
  }

  async getAnalytics(
    userId: string,
    query: {
      period?: PeriodFilter;
      startDate?: string;
      endDate?: string;
      currency?: Currency;
      scope?: 'PERSONAL' | 'ALL';
    },
    timeZone?: string,
  ) {
    const period = query.period ?? 'month';
    const currency = query.currency ?? Currency.BOB;
    const scopeFilter = query.scope ?? 'PERSONAL';
    const dateRange = resolveDateRange(
      period,
      query.startDate,
      query.endDate,
      timeZone,
    );

    const where: Prisma.TransactionWhereInput = {
      userId,
      currency,
      ...(dateRange ? { date: dateRange } : {}),
      type: {
        in:
          scopeFilter === 'PERSONAL'
            ? [TransactionType.INCOME, TransactionType.EXPENSE]
            : [
                TransactionType.INCOME,
                TransactionType.EXPENSE,
                TransactionType.RESALE_PURCHASE,
                TransactionType.RESALE_EXTRA_COST,
                TransactionType.RESALE_SALE,
              ],
      },
      ...(scopeFilter === 'PERSONAL'
        ? { scope: TransactionScope.PERSONAL }
        : {
            scope: {
              notIn: [TransactionScope.ADJUSTMENT, TransactionScope.TRANSFER],
            },
          }),
    };

    const [transactions, accounts] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, color: true, icon: true } },
          account: { select: { id: true, name: true, color: true, type: true } },
        },
        orderBy: { date: 'asc' },
      }),
      this.prisma.account.findMany({
        where: { userId, currency, isArchived: false },
        select: {
          id: true,
          name: true,
          color: true,
          type: true,
          currentBalance: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    let totalIncome = 0;
    let totalExpense = 0;

    const expenseCatMap = new Map<
      string,
      {
        categoryId: string | null;
        name: string;
        color: string;
        icon: string;
        total: number;
        count: number;
      }
    >();

    const incomeCatMap = new Map<
      string,
      {
        categoryId: string | null;
        name: string;
        color: string;
        icon: string;
        total: number;
        count: number;
      }
    >();

    const accountMap = new Map<
      string,
      {
        accountId: string;
        name: string;
        color: string;
        income: number;
        expense: number;
        count: number;
      }
    >();

    for (const acc of accounts) {
      accountMap.set(acc.id, {
        accountId: acc.id,
        name: acc.name,
        color: acc.color,
        income: 0,
        expense: 0,
        count: 0,
      });
    }

    const dailyMap = new Map<string, { date: string; income: number; expense: number }>();

    for (const tx of transactions) {
      const amount = toNumber(tx.amount);
      const isIncome =
        tx.type === TransactionType.INCOME ||
        tx.type === TransactionType.RESALE_SALE;

      if (isIncome) {
        totalIncome += amount;
      } else {
        totalExpense += amount;
      }

      // Category aggregation
      const catKey = tx.category?.id ?? 'uncategorized';
      const targetCatMap = isIncome ? incomeCatMap : expenseCatMap;
      const existingCat = targetCatMap.get(catKey) ?? {
        categoryId: tx.category?.id ?? null,
        name: tx.category?.name ?? 'Sin categoría',
        color: tx.category?.color ?? '#64748b',
        icon: tx.category?.icon ?? 'tag',
        total: 0,
        count: 0,
      };
      existingCat.total = Number((existingCat.total + amount).toFixed(2));
      existingCat.count += 1;
      targetCatMap.set(catKey, existingCat);

      // Account aggregation
      const existingAcc = accountMap.get(tx.accountId) ?? {
        accountId: tx.account.id,
        name: tx.account.name,
        color: tx.account.color,
        income: 0,
        expense: 0,
        count: 0,
      };
      if (isIncome) {
        existingAcc.income = Number((existingAcc.income + amount).toFixed(2));
      } else {
        existingAcc.expense = Number((existingAcc.expense + amount).toFixed(2));
      }
      existingAcc.count += 1;
      accountMap.set(tx.accountId, existingAcc);

      // Daily trend aggregation in user's local timezone (YYYY-MM-DD)
      const dateKey = formatLocalDateKey(tx.date, timeZone ?? 'America/La_Paz');
      const existingDay = dailyMap.get(dateKey) ?? {
        date: dateKey,
        income: 0,
        expense: 0,
      };
      if (isIncome) {
        existingDay.income = Number((existingDay.income + amount).toFixed(2));
      } else {
        existingDay.expense = Number((existingDay.expense + amount).toFixed(2));
      }
      dailyMap.set(dateKey, existingDay);
    }

    totalIncome = Number(totalIncome.toFixed(2));
    totalExpense = Number(totalExpense.toFixed(2));
    const net = Number((totalIncome - totalExpense).toFixed(2));
    const savingsRate =
      totalIncome > 0
        ? Number((((totalIncome - totalExpense) / totalIncome) * 100).toFixed(1))
        : 0;

    const byCategory = Array.from(expenseCatMap.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => ({
        ...item,
        percentage:
          totalExpense > 0
            ? Number(((item.total / totalExpense) * 100).toFixed(1))
            : 0,
      }));

    const incomeByCategory = Array.from(incomeCatMap.values())
      .sort((a, b) => b.total - a.total)
      .map((item) => ({
        ...item,
        percentage:
          totalIncome > 0
            ? Number(((item.total / totalIncome) * 100).toFixed(1))
            : 0,
      }));

    const byAccount = Array.from(accountMap.values())
      .map((acc) => ({
        ...acc,
        net: Number((acc.income - acc.expense).toFixed(2)),
      }))
      .sort((a, b) => b.expense - a.expense);

    const dailyTrend = Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    return {
      period,
      currency,
      scope: scopeFilter,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        net,
        savingsRate,
        transactionCount: transactions.length,
      },
      byCategory,
      incomeByCategory,
      byAccount,
      dailyTrend,
    };
  }

  private async evaluateCategoryBudgetAlert(
    userId: string,
    categoryId: string | null,
    currency: Currency,
    timeZone?: string,
    preloadedCategory?: {
      id: string;
      name: string;
      monthlyBudget: Prisma.Decimal | null;
      budgetCurrency: Currency;
    } | null,
  ) {
    if (!categoryId) return null;
    const category =
      preloadedCategory !== undefined
        ? preloadedCategory
        : await this.prisma.category.findFirst({
            where: { id: categoryId, userId, type: CategoryType.EXPENSE },
            select: {
              id: true,
              name: true,
              monthlyBudget: true,
              budgetCurrency: true,
            },
          });
    if (
      !category ||
      category.monthlyBudget === null ||
      category.budgetCurrency !== currency
    ) {
      return null;
    }

    const monthlyBudget = toNumber(category.monthlyBudget);
    if (monthlyBudget <= 0) return null;

    const tz = getTimeZoneBoundaries(timeZone);
    const agg = await this.prisma.transaction.aggregate({
      where: {
        userId,
        categoryId: category.id,
        type: TransactionType.EXPENSE,
        scope: TransactionScope.PERSONAL,
        currency,
        date: { gte: tz.startOfMonth, lte: tz.endOfMonth },
      },
      _sum: { amount: true },
    });

    const spentThisMonth = toNumber(agg._sum.amount);
    const usagePercent = Number(((spentThisMonth / monthlyBudget) * 100).toFixed(1));
    if (usagePercent < 80) return null;

    return {
      categoryId: category.id,
      categoryName: category.name,
      currency,
      monthlyBudget,
      spentThisMonth,
      remainingBudget: Number((monthlyBudget - spentThisMonth).toFixed(2)),
      usagePercent,
      status: usagePercent >= 100 ? ('EXCEEDED' as const) : ('WARNING' as const),
    };
  }

  async create(userId: string, dto: CreateTransactionDto, timeZone?: string) {
    const amount = new Prisma.Decimal(dto.amount);
    const receiptUrl = sanitizeReceiptPath(userId, dto.receiptUrl);

    const result = await this.prisma.$transaction(async (tx) => {
      const [account, category] = await Promise.all([
        tx.account.findFirst({
          where: { id: dto.accountId, userId },
        }),
        dto.categoryId
          ? tx.category.findFirst({
              where: { id: dto.categoryId, userId },
            })
          : Promise.resolve(null),
      ]);

      if (!account) {
        throw new NotFoundException('La cuenta seleccionada no existe.');
      }
      if (account.isArchived) {
        throw new BadRequestException(
          'No puedes registrar movimientos en una cuenta archivada.',
        );
      }

      if (dto.categoryId) {
        if (!category) {
          throw new NotFoundException('La categoría seleccionada no existe.');
        }
        const expectedCatType =
          dto.type === 'INCOME' ? CategoryType.INCOME : CategoryType.EXPENSE;
        if (category.type !== expectedCatType) {
          throw new BadRequestException(
            `La categoría "${category.name}" no corresponde a un ${dto.type === 'INCOME' ? 'ingreso' : 'gasto'}.`,
          );
        }
      }

      if (
        dto.type === 'EXPENSE' &&
        account.type !== AccountType.CREDIT_CARD &&
        account.currentBalance.lt(amount)
      ) {
        throw new BadRequestException(
          `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
        );
      }

      const finalDescription =
        dto.description?.trim() ||
        category?.name ||
        (dto.type === 'INCOME' ? 'Ingreso' : 'Gasto');

      const [updatedAccount, created] = await Promise.all([
        tx.account.update({
          where: { id: account.id },
          data: {
            currentBalance:
              dto.type === 'INCOME'
                ? { increment: amount }
                : { decrement: amount },
          },
          select: { currentBalance: true },
        }),
        tx.transaction.create({
          data: {
            userId,
            type:
              dto.type === 'INCOME'
                ? TransactionType.INCOME
                : TransactionType.EXPENSE,
            scope: TransactionScope.PERSONAL,
            amount,
            currency: account.currency,
            accountId: account.id,
            categoryId: dto.categoryId ?? null,
            description: finalDescription,
            notes: dto.notes?.trim() || null,
            receiptUrl,
            date: dto.date ? new Date(dto.date) : new Date(),
          },
        }),
      ]);

      return {
        transaction: {
          ...created,
          amount: toNumber(created.amount),
          account: {
            id: account.id,
            name: account.name,
            currency: account.currency,
            color: account.color,
          },
          category: category
            ? {
                id: category.id,
                name: category.name,
                color: category.color,
                icon: category.icon,
              }
            : null,
        },
        accountBalance: toNumber(updatedAccount.currentBalance),
        currency: account.currency,
        budgetCategory:
          dto.type === 'EXPENSE' &&
          category &&
          category.monthlyBudget !== null &&
          category.budgetCurrency === account.currency
            ? {
                id: category.id,
                name: category.name,
                monthlyBudget: category.monthlyBudget,
                budgetCurrency: category.budgetCurrency,
              }
            : null,
      };
    }, TX_OPTIONS);

    const budgetAlert = result.budgetCategory
      ? await this.evaluateCategoryBudgetAlert(
          userId,
          result.budgetCategory.id,
          result.currency,
          timeZone,
          result.budgetCategory,
        )
      : null;

    return {
      transaction: result.transaction,
      accountBalance: result.accountBalance,
      budgetAlert,
    };
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateTransactionDto,
    timeZone?: string,
  ) {
    const sanitizedReceipt =
      dto.receiptUrl !== undefined
        ? sanitizeReceiptPath(userId, dto.receiptUrl)
        : undefined;

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findFirst({
        where: { id, userId },
      });

      if (!existing) {
        throw new NotFoundException('Movimiento no encontrado.');
      }

      if (existing.scope === TransactionScope.ADJUSTMENT) {
        throw new BadRequestException(
          'Los ajustes manuales de saldo no se pueden editar directamente para mantener la integridad de tu historial.',
        );
      }

      if (existing.scope === TransactionScope.TRANSFER || existing.goalId !== null) {
        throw new BadRequestException(
          'Este movimiento pertenece a un Objetivo, Deuda o Traspaso. Gestiónalo o reviértelo desde su módulo correspondiente para no descuadrar tus cuentas.',
        );
      }

      if (existing.scope === TransactionScope.RESALE || existing.resaleItemId !== null) {
        throw new BadRequestException(
          'Este movimiento pertenece al módulo de Inventario / Compra y Venta. Gestiónalo desde ahí.',
        );
      }

      if (
        existing.type !== TransactionType.INCOME &&
        existing.type !== TransactionType.EXPENSE
      ) {
        throw new BadRequestException(
          'Solo los ingresos y egresos personales se pueden editar desde aquí.',
        );
      }

      const newType =
        dto.type !== undefined
          ? dto.type === 'INCOME'
            ? TransactionType.INCOME
            : TransactionType.EXPENSE
          : existing.type;

      const newAmount =
        dto.amount !== undefined
          ? new Prisma.Decimal(dto.amount)
          : existing.amount;

      const newAccountId = dto.accountId ?? existing.accountId;
      const newCategoryId =
        dto.categoryId !== undefined ? dto.categoryId : existing.categoryId;

      const accountIdsToFetch =
        newAccountId === existing.accountId
          ? [existing.accountId]
          : [existing.accountId, newAccountId];

      const [accountsFound, category] = await Promise.all([
        tx.account.findMany({
          where: { id: { in: accountIdsToFetch }, userId },
        }),
        newCategoryId
          ? tx.category.findFirst({
              where: { id: newCategoryId, userId },
            })
          : Promise.resolve(null),
      ]);

      if (newCategoryId) {
        if (!category) {
          throw new NotFoundException('La categoría seleccionada no existe.');
        }
        const expectedCatType =
          newType === TransactionType.INCOME
            ? CategoryType.INCOME
            : CategoryType.EXPENSE;
        if (category.type !== expectedCatType) {
          throw new BadRequestException(
            `La categoría "${category.name}" no corresponde a un ${newType === TransactionType.INCOME ? 'ingreso' : 'gasto'}.`,
          );
        }
      }

      const oldAccount = accountsFound.find((a) => a.id === existing.accountId);
      if (!oldAccount) {
        throw new NotFoundException('Cuenta original no encontrada.');
      }

      const targetAccount =
        newAccountId === existing.accountId
          ? oldAccount
          : accountsFound.find((a) => a.id === newAccountId);

      if (!targetAccount) {
        throw new NotFoundException('La cuenta destino no existe.');
      }
      if (newAccountId !== existing.accountId && targetAccount.isArchived) {
        throw new BadRequestException(
          'No puedes mover un registro a una cuenta archivada.',
        );
      }

      const oldSignedDelta =
        existing.type === TransactionType.INCOME
          ? existing.amount
          : existing.amount.neg();
      const newSignedDelta =
        newType === TransactionType.INCOME ? newAmount : newAmount.neg();

      if (oldAccount.id === targetAccount.id) {
        const netChange = newSignedDelta.sub(oldSignedDelta);
        const projectedBalance = oldAccount.currentBalance.add(netChange);
        if (
          oldAccount.type !== AccountType.CREDIT_CARD &&
          projectedBalance.lt(0)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${oldAccount.name}" para aplicar este cambio.`,
          );
        }
        if (!netChange.eq(0)) {
          await tx.account.update({
            where: { id: oldAccount.id },
            data: { currentBalance: projectedBalance },
          });
        }
      } else {
        // Revert old account
        const oldProjected = oldAccount.currentBalance.sub(oldSignedDelta);
        if (
          oldAccount.type !== AccountType.CREDIT_CARD &&
          oldProjected.lt(0)
        ) {
          throw new BadRequestException(
            `No se puede cambiar de cuenta porque "${oldAccount.name}" quedaría con saldo negativo.`,
          );
        }
        // Apply to new account
        const newProjected = targetAccount.currentBalance.add(newSignedDelta);
        if (
          targetAccount.type !== AccountType.CREDIT_CARD &&
          newProjected.lt(0)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${targetAccount.name}". Disponible: ${toNumber(targetAccount.currentBalance)} ${targetAccount.currency}.`,
          );
        }

        await Promise.all([
          tx.account.update({
            where: { id: oldAccount.id },
            data: { currentBalance: oldProjected },
          }),
          tx.account.update({
            where: { id: targetAccount.id },
            data: { currentBalance: newProjected },
          }),
        ]);
      }

      const row = await tx.transaction.update({
        where: { id },
        data: {
          type: newType,
          amount: newAmount,
          currency: targetAccount.currency,
          accountId: targetAccount.id,
          categoryId: newCategoryId,
          ...(dto.description !== undefined
            ? { description: dto.description.trim() || existing.description }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes ? dto.notes.trim() : null }
            : {}),
          ...(sanitizedReceipt !== undefined
            ? { receiptUrl: sanitizedReceipt }
            : {}),
          ...(dto.date !== undefined ? { date: new Date(dto.date) } : {}),
        },
      });

      return {
        updated: {
          ...row,
          amount: toNumber(row.amount),
          account: {
            id: targetAccount.id,
            name: targetAccount.name,
            currency: targetAccount.currency,
            color: targetAccount.color,
          },
          category: category
            ? {
                id: category.id,
                name: category.name,
                color: category.color,
                icon: category.icon,
              }
            : null,
        },
        budgetCategory:
          newType === TransactionType.EXPENSE &&
          category &&
          category.monthlyBudget !== null &&
          category.budgetCurrency === targetAccount.currency
            ? {
                id: category.id,
                name: category.name,
                monthlyBudget: category.monthlyBudget,
                budgetCurrency: category.budgetCurrency,
              }
            : null,
      };
    }, TX_OPTIONS);

    const budgetAlert = result.budgetCategory
      ? await this.evaluateCategoryBudgetAlert(
          userId,
          result.budgetCategory.id,
          result.updated.currency,
          timeZone,
          result.budgetCategory,
        )
      : null;

    return {
      ...result.updated,
      budgetAlert,
    };
  }

  async remove(userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findFirst({
        where: { id, userId },
      });

      if (!existing) {
        throw new NotFoundException('Movimiento no encontrado.');
      }

      if (existing.scope === TransactionScope.ADJUSTMENT) {
        throw new BadRequestException(
          'Los ajustes manuales de saldo no se pueden eliminar directamente para mantener tu historial cuadrado.',
        );
      }

      if (existing.scope === TransactionScope.TRANSFER || existing.goalId !== null) {
        throw new BadRequestException(
          'Este movimiento pertenece a un Objetivo, Deuda o Traspaso. Reviértelo desde su módulo correspondiente para no descuadrar tus cuentas.',
        );
      }

      if (existing.scope === TransactionScope.RESALE || existing.resaleItemId !== null) {
        throw new BadRequestException(
          'Este movimiento pertenece al módulo de Inventario / Compra y Venta. Reviértelo desde ahí.',
        );
      }

      if (
        existing.type !== TransactionType.INCOME &&
        existing.type !== TransactionType.EXPENSE
      ) {
        throw new BadRequestException(
          'Solo los ingresos y egresos personales se eliminan aquí. Para traspasos usa "Revertir traspaso" en Cuentas.',
        );
      }

      const account = await tx.account.findFirst({
        where: { id: existing.accountId, userId },
      });

      if (!account) {
        throw new NotFoundException('Cuenta asociada no encontrada.');
      }

      if (
        existing.type === TransactionType.INCOME &&
        account.type !== AccountType.CREDIT_CARD &&
        account.currentBalance.lt(existing.amount)
      ) {
        throw new BadRequestException(
          `No se puede eliminar este ingreso porque "${account.name}" no tiene suficiente saldo (${toNumber(account.currentBalance)} ${account.currency}).`,
        );
      }

      await tx.account.update({
        where: { id: account.id },
        data: {
          currentBalance:
            existing.type === TransactionType.INCOME
              ? { decrement: existing.amount }
              : { increment: existing.amount },
        },
      });

      await tx.transaction.delete({ where: { id } });
      return { deleted: true, id, receiptUrl: existing.receiptUrl };
    }, TX_OPTIONS);
  }
}
