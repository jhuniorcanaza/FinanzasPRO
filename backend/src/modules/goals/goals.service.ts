import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import {
  AccountType,
  CategoryType,
  Currency,
  GoalStatus,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  diffCalendarDaysInTimeZone,
  getTimeZoneBoundaries,
  getWallClockParts,
  wallClockToUtcDate,
} from '../../common/utils/timezone.util';
import {
  decryptFieldValue,
  encryptFieldValue,
  isEncryptedFieldValue,
} from '../../common/security/field-crypto.util';
import {
  ContributeGoalDto,
  SpendGoalDto,
  WithdrawGoalDto,
} from './dto/goal-movement.dto';
import { CreateGoalDto, UpdateGoalDto } from './dto/goal.dto';
import {
  CreateRecurringExpenseDto,
  PayRecurringExpenseDto,
  UpdateRecurringExpenseDto,
} from './dto/recurring-expense.dto';

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

export interface ServiceDetailItem {
  label: string;
  value: string;
  secret?: boolean;
}

export interface GoalSourceBreakdownItem {
  accountId: string;
  accountName: string;
  color: string;
  amount: number;
}

function computeGoalSourceBreakdown(
  transactions: Array<{
    type: TransactionType;
    scope: TransactionScope;
    amount: Prisma.Decimal | number;
    account: { id: string; name: string; currency: Currency; color: string };
  }>,
  currentAmount: number,
  isPurchased: boolean,
): {
  sourceBreakdown: GoalSourceBreakdownItem[];
  externalSavedAmount: number;
  primaryAccountId: string | null;
} {
  if (isPurchased || currentAmount <= 0) {
    return {
      sourceBreakdown: [],
      externalSavedAmount: 0,
      primaryAccountId: null,
    };
  }

  const byAcc = new Map<
    string,
    { accountId: string; accountName: string; color: string; net: number }
  >();

  for (const tx of transactions) {
    const amt = toNumber(tx.amount);
    if (amt <= 0) continue;

    let delta = 0;
    if (tx.type === TransactionType.GOAL_CONTRIBUTION) {
      delta = amt;
    } else if (
      tx.type === TransactionType.INCOME &&
      tx.scope === TransactionScope.TRANSFER
    ) {
      delta = -amt;
    } else {
      continue;
    }

    const entry = byAcc.get(tx.account.id) ?? {
      accountId: tx.account.id,
      accountName: tx.account.name,
      color: tx.account.color,
      net: 0,
    };
    entry.net = round2(entry.net + delta);
    byAcc.set(tx.account.id, entry);
  }

  const positive = Array.from(byAcc.values())
    .filter((e) => e.net > 0)
    .sort((a, b) => b.net - a.net);

  const positiveSum = round2(positive.reduce((sum, e) => sum + e.net, 0));

  let breakdown: GoalSourceBreakdownItem[] = [];
  if (positiveSum > 0) {
    if (positiveSum <= currentAmount) {
      breakdown = positive.map((e) => ({
        accountId: e.accountId,
        accountName: e.accountName,
        color: e.color,
        amount: round2(e.net),
      }));
    } else {
      // Scale proportionally so sum(breakdown) === currentAmount with zero centavo drift
      let allocated = 0;
      breakdown = positive.map((e, idx) => {
        const amt =
          idx === positive.length - 1
            ? round2(Math.max(0, currentAmount - allocated))
            : round2((e.net / positiveSum) * currentAmount);
        allocated = round2(allocated + amt);
        return {
          accountId: e.accountId,
          accountName: e.accountName,
          color: e.color,
          amount: amt,
        };
      });
      breakdown = breakdown.filter((b) => b.amount > 0);
    }
  }

  const fromAccountsTotal = round2(
    breakdown.reduce((sum, b) => sum + b.amount, 0),
  );
  const externalSavedAmount = round2(
    Math.max(0, currentAmount - fromAccountsTotal),
  );

  return {
    sourceBreakdown: breakdown,
    externalSavedAmount,
    primaryAccountId: breakdown[0]?.accountId ?? null,
  };
}

function sanitizePaymentUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('bad protocol');
    }
    return parsed.toString();
  } catch {
    throw new BadRequestException(
      'El enlace de pago en línea no es una URL válida (ej. https://...).',
    );
  }
}

function parseServiceDetails(raw: unknown): ServiceDetailItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ServiceDetailItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === 'string' ? rec.label.trim() : '';
    const rawValue = typeof rec.value === 'string' ? rec.value.trim() : '';
    const value = decryptFieldValue(rawValue).trim();
    if (!label || !value) continue;
    cleaned.push({
      label: label.slice(0, 50),
      value: value.slice(0, 120),
      ...(rec.secret === true ? { secret: true } : {}),
    });
    if (cleaned.length >= 8) break;
  }
  return cleaned;
}

function encryptServiceDetailsForStorage(raw: unknown): ServiceDetailItem[] {
  const cleaned = parseServiceDetails(raw);
  return cleaned.map((item) => ({
    label: item.label,
    value: encryptFieldValue(item.value),
    ...(item.secret === true ? { secret: true } : {}),
  }));
}

function sanitizeReceiptPaths(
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
  for (const seg of segments) {
    if (seg.includes('..') || !seg.startsWith(`${userId}/`)) {
      throw new BadRequestException('Ruta de comprobante inválida.');
    }
  }
  return segments.join('|');
}

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function buildMonthlyDueDate(
  year: number,
  month1Based: number,
  dayOfMonth: number,
  timeZone = 'America/La_Paz',
): Date {
  const daysInMonth = new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, dayOfMonth), daysInMonth);
  return wallClockToUtcDate(year, month1Based, safeDay, 12, 0, 0, 0, timeZone);
}

function addMonthsPreservingDay(
  baseDate: Date,
  monthsToAdd: number,
  dayOfMonth: number,
  timeZone = 'America/La_Paz',
): Date {
  const p = getWallClockParts(baseDate, timeZone);
  const totalMonths = p.year * 12 + (p.month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  return buildMonthlyDueDate(targetYear, targetMonth, dayOfMonth, timeZone);
}

function computeBillMetrics(
  dueDate: Date,
  isActive: boolean,
  localYear: number,
  localMonth: number,
  localDay: number,
  timeZone: string,
) {
  const due = getWallClockParts(dueDate, timeZone);
  const todayUtc = Date.UTC(localYear, localMonth - 1, localDay);
  const dueUtc = Date.UTC(due.year, due.month - 1, due.day);
  const daysUntilDue = Math.round((dueUtc - todayUtc) / 86_400_000);

  const monthDiff = (localYear - due.year) * 12 + (localMonth - due.month);
  // If due is in a future month (monthDiff < 0), 0 months pending for current month!
  const unpaidMonthsCount = !isActive
    ? 0
    : monthDiff < 0
      ? 0
      : monthDiff + 1;

  let billStatus: 'PAID_AHEAD' | 'UPCOMING' | 'DUE_SOON' | 'OVERDUE' =
    'UPCOMING';
  if (!isActive || unpaidMonthsCount === 0) {
    billStatus = 'PAID_AHEAD';
  } else if (daysUntilDue < 0) {
    billStatus = 'OVERDUE';
  } else if (daysUntilDue <= 3) {
    billStatus = 'DUE_SOON';
  } else {
    billStatus = 'UPCOMING';
  }

  return {
    daysUntilDue,
    unpaidMonthsCount,
    billStatus,
    isPendingThisMonth: isActive && unpaidMonthsCount > 0,
  };
}

@Injectable()
export class GoalsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(GoalsService.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    // Non-blocking background upgrade: encrypt any legacy plaintext serviceDetails rows
    // once the new backend boots in production (zero downtime before deploy).
    void this.encryptLegacyServiceDetails().catch((err) => {
      this.logger.warn(
        `No se pudo verificar el cifrado de datos de servicios al iniciar: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  async encryptLegacyServiceDetails(): Promise<number> {
    const rows = await this.prisma.recurringExpense.findMany({
      select: { id: true, serviceDetails: true },
    });
    let upgraded = 0;
    for (const row of rows) {
      if (!Array.isArray(row.serviceDetails) || row.serviceDetails.length === 0) {
        continue;
      }
      const needsEncryption = row.serviceDetails.some((item) => {
        if (!item || typeof item !== 'object') return false;
        const val = (item as Record<string, unknown>).value;
        return (
          typeof val === 'string' &&
          val.trim().length > 0 &&
          !isEncryptedFieldValue(val.trim())
        );
      });
      if (!needsEncryption) continue;

      const encrypted = encryptServiceDetailsForStorage(row.serviceDetails);
      await this.prisma.recurringExpense.update({
        where: { id: row.id },
        data: {
          serviceDetails: encrypted as unknown as Prisma.InputJsonValue,
        },
      });
      upgraded += 1;
    }
    if (upgraded > 0) {
      this.logger.log(
        `Cifrados en reposo (AES-256-GCM) los identificadores de ${upgraded} servicio(s).`,
      );
    }
    return upgraded;
  }

  private formatGoal(
    goal: Prisma.GoalGetPayload<{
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
    now: Date,
    timeZone?: string,
  ) {
    const targetAmount = toNumber(goal.targetAmount);
    const currentAmount = toNumber(goal.currentAmount);
    const isPurchased = Boolean(goal.purchasedAt);
    const spentAmount =
      goal.spentAmount !== null ? toNumber(goal.spentAmount) : null;
    const remainingAmount = isPurchased
      ? 0
      : round2(Math.max(0, targetAmount - currentAmount));
    const effectiveStatus =
      !isPurchased &&
      goal.status === GoalStatus.COMPLETED &&
      remainingAmount > 0
        ? GoalStatus.ACTIVE
        : goal.status;
    const progressPercent = isPurchased
      ? 100
      : targetAmount > 0
        ? Math.min(100, Number(((currentAmount / targetAmount) * 100).toFixed(1)))
        : 0;

    // Unified timezone-aware calendar day diff (matches /reminders and /bills)
    const diffDays = diffCalendarDaysInTimeZone(goal.targetDate, now, timeZone);
    const isOverdue =
      !isPurchased &&
      diffDays < 0 &&
      effectiveStatus === GoalStatus.ACTIVE &&
      remainingAmount > 0;
    const daysRemaining = Math.max(0, diffDays);
    const divisorDays = Math.max(1, daysRemaining);

    const requiredPerDay =
      remainingAmount > 0 ? round2(remainingAmount / divisorDays) : 0;
    const requiredPerWeek =
      remainingAmount > 0
        ? round2(Math.min(remainingAmount, requiredPerDay * 7))
        : 0;
    const requiredPerMonth =
      remainingAmount > 0
        ? round2(Math.min(remainingAmount, requiredPerDay * 30))
        : 0;

    const { sourceBreakdown, externalSavedAmount, primaryAccountId } =
      computeGoalSourceBreakdown(goal.transactions, currentAmount, isPurchased);

    return {
      id: goal.id,
      name: goal.name,
      targetAmount,
      currentAmount,
      spentAmount,
      purchasedAt: goal.purchasedAt,
      isPurchased,
      remainingAmount,
      progressPercent,
      currency: goal.currency,
      targetDate: goal.targetDate,
      status: effectiveStatus,
      priority: goal.priority,
      icon: goal.icon,
      color: goal.color,
      daysRemaining,
      isOverdue,
      requiredPerDay,
      requiredPerWeek,
      requiredPerMonth,
      sourceBreakdown,
      externalSavedAmount,
      primaryAccountId,
      contributionsCount: goal.transactions.length,
      recentContributions: goal.transactions
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .slice(0, 10)
        .map((tx) => ({
          id: tx.id,
          amount: toNumber(tx.amount),
          currency: tx.currency,
          description: tx.description,
          notes: tx.notes,
          date: tx.date,
          account: tx.account,
        })),
      createdAt: goal.createdAt,
      updatedAt: goal.updatedAt,
    };
  }

  async getOverview(
    userId: string,
    currency: Currency = Currency.BOB,
    timeZone?: string,
  ) {
    const now = new Date();
    const {
      timeZone: tz,
      localYear,
      localMonth,
      localDay,
      daysRemainingInMonth,
      startOfToday,
      endOfToday,
      startOfMonth,
      last30DaysStart,
    } = getTimeZoneBoundaries(timeZone, now);

    const [
      goals,
      recurringExpenses,
      personalAccounts,
      recentPersonalExpenses,
      userProfile,
    ] = await Promise.all([
      this.prisma.goal.findMany({
        where: { userId, currency },
        include: {
          transactions: {
            include: {
              account: {
                select: { id: true, name: true, currency: true, color: true },
              },
            },
          },
        },
        orderBy: [{ status: 'asc' }, { priority: 'asc' }, { targetDate: 'asc' }],
      }),
      this.prisma.recurringExpense.findMany({
        where: { userId, currency },
        orderBy: [{ isActive: 'desc' }, { nextDueDate: 'asc' }, { dayOfMonth: 'asc' }],
      }),
      this.prisma.account.findMany({
        where: {
          userId,
          currency,
          isArchived: false,
          isBusinessCapital: false,
          type: { not: AccountType.CREDIT_CARD },
        },
        select: { id: true, currentBalance: true },
      }),
      this.prisma.transaction.findMany({
        where: {
          userId,
          currency,
          type: TransactionType.EXPENSE,
          scope: TransactionScope.PERSONAL,
          date: { gte: last30DaysStart, lte: endOfToday },
        },
        include: {
          category: { select: { id: true, name: true, color: true, icon: true } },
        },
      }),
      this.prisma.userProfile.findUnique({
        where: { id: userId },
        select: { protectedReserve: true, defaultCurrency: true },
      }),
    ]);

    const formattedGoals = goals.map((g) => this.formatGoal(g, now, tz));
    const activeGoals = formattedGoals.filter(
      (g) => g.status === GoalStatus.ACTIVE && g.remainingAmount > 0,
    );

    const formattedRecurring = recurringExpenses.map((r) => {
      const amt = toNumber(r.amount);
      const metrics = computeBillMetrics(
        r.nextDueDate,
        r.isActive,
        localYear,
        localMonth,
        localDay,
        tz,
      );
      return {
        id: r.id,
        name: r.name,
        amount: amt,
        billingType: (r.billingType === 'VARIABLE' ? 'VARIABLE' : 'FIXED') as
          | 'FIXED'
          | 'VARIABLE',
        currency: r.currency,
        dayOfMonth: r.dayOfMonth,
        nextDueDate: r.nextDueDate,
        lastPaidAt: r.lastPaidAt,
        lastPaidAmount:
          r.lastPaidAmount !== null ? toNumber(r.lastPaidAmount) : null,
        paymentUrl: r.paymentUrl,
        isAutoDebit: r.isAutoDebit,
        serviceDetails: parseServiceDetails(r.serviceDetails),
        accountId: r.accountId,
        notes: r.notes,
        isActive: r.isActive,
        ...metrics,
        estimatedDueTotal: round2(amt * metrics.unpaidMonthsCount),
      };
    });

    const fixedExpensesMonthly = round2(
      formattedRecurring
        .filter((r) => r.isActive)
        .reduce((sum, r) => sum + r.amount, 0),
    );
    const fixedExpensesRemaining = round2(
      formattedRecurring
        .filter((r) => r.isPendingThisMonth)
        .reduce((sum, r) => sum + r.estimatedDueTotal, 0),
    );

    const personalLiquidity = round2(
      personalAccounts.reduce((sum, a) => sum + toNumber(a.currentBalance), 0),
    );

    let spentToday = 0;
    let spentThisMonth = 0;
    const catTotals = new Map<
      string,
      { name: string; color: string; icon: string; total30d: number; count: number }
    >();

    const nonDiscretionaryNames = new Set([
      'servicios',
      'servicio',
      'servicios básicos',
      'servicios basicos',
      'alquiler',
      'renta',
      'hipoteca',
      'vivienda',
      'impuestos',
      'educación',
      'educacion',
      'salud',
      'seguro',
      'seguros',
    ]);
    const recurringCategoryIds = new Set(
      recurringExpenses
        .filter((r) => r.isActive && r.categoryId)
        .map((r) => r.categoryId!),
    );
    const recurringNamesLower = recurringExpenses
      .filter((r) => r.isActive)
      .map((r) => r.name.trim().toLowerCase())
      .filter((n) => n.length >= 3);

    for (const tx of recentPersonalExpenses) {
      const amt = toNumber(tx.amount);
      if (tx.date >= startOfToday && tx.date <= endOfToday) {
        spentToday += amt;
      }
      if (tx.date >= startOfMonth) {
        spentThisMonth += amt;
      }

      // Skip fixed utility/essential categories & recurring bill payments from
      // "cut 20%" saving suggestions so Finly only suggests trimming discretionary spending.
      const catNameLower = (tx.category?.name ?? '').trim().toLowerCase();
      const descLower = (tx.description ?? '').trim().toLowerCase();
      const isFixedBillPayment =
        (tx.category?.id && recurringCategoryIds.has(tx.category.id)) ||
        nonDiscretionaryNames.has(catNameLower) ||
        recurringNamesLower.some(
          (bName) =>
            descLower === bName ||
            descLower.startsWith(`pago ${bName}`) ||
            descLower.includes(bName),
        );
      if (isFixedBillPayment) continue;

      const key = tx.category?.id ?? 'uncategorized';
      const entry = catTotals.get(key) ?? {
        name: tx.category?.name ?? 'Sin categoría',
        color: tx.category?.color ?? '#64748b',
        icon: tx.category?.icon ?? 'tag',
        total30d: 0,
        count: 0,
      };
      entry.total30d = round2(entry.total30d + amt);
      entry.count += 1;
      catTotals.set(key, entry);
    }

    spentToday = round2(spentToday);
    spentThisMonth = round2(spentThisMonth);

    // Goal savings quota for the remaining days of the current month
    const goalsRequiredPerDay = round2(
      activeGoals.reduce((sum, g) => sum + g.requiredPerDay, 0),
    );
    const goalsRequiredPerWeek = round2(
      activeGoals.reduce((sum, g) => sum + g.requiredPerWeek, 0),
    );
    const goalsRequiredPerMonth = round2(
      activeGoals.reduce((sum, g) => sum + g.requiredPerMonth, 0),
    );
    const goalsRequiredRemainingInMonth = round2(
      activeGoals.reduce(
        (sum, g) =>
          sum + Math.min(g.remainingAmount, g.requiredPerDay * daysRemainingInMonth),
        0,
      ),
    );

    // Start-of-day liquidity prevents double-counting today's spending;
    // protectedReserve shields emergency/untouchable savings from daily burn calculation.
    const personalLiquidityAtStartOfDay = round2(personalLiquidity + spentToday);
    const protectedReserve =
      userProfile && userProfile.defaultCurrency === currency
        ? toNumber(userProfile.protectedReserve)
        : 0;
    const spendableThisMonth = round2(
      Math.max(
        0,
        personalLiquidityAtStartOfDay -
          protectedReserve -
          fixedExpensesRemaining -
          goalsRequiredRemainingInMonth,
      ),
    );

    const dailySpendingLimit = round2(spendableThisMonth / daysRemainingInMonth);
    const remainingToday = round2(dailySpendingLimit - spentToday);

    let status: 'GREEN' | 'YELLOW' | 'RED' = 'GREEN';
    if (spentToday > dailySpendingLimit) {
      status = 'RED';
    } else if (
      dailySpendingLimit > 0 &&
      spentToday > dailySpendingLimit * 0.75
    ) {
      status = 'YELLOW';
    } else if (dailySpendingLimit === 0 && spentToday > 0) {
      status = 'RED';
    }

    const totalSavedInGoals = round2(
      formattedGoals.reduce((sum, g) => sum + g.currentAmount, 0),
    );
    const totalTargetInActiveGoals = round2(
      activeGoals.reduce((sum, g) => sum + g.targetAmount, 0),
    );

    // Actionable saving suggestions from top 3 spending categories in last 30 days
    const primaryGoal = activeGoals[0] ?? null;
    const savingSuggestions = Array.from(catTotals.values())
      .filter((c) => c.total30d >= 20)
      .sort((a, b) => b.total30d - a.total30d)
      .slice(0, 3)
      .map((cat) => {
        const monthlyCut20 = round2(cat.total30d * 0.2);
        const dailyCut20 = round2(monthlyCut20 / 30);
        const extraDaysSavedForGoal =
          primaryGoal && primaryGoal.requiredPerDay > 0
            ? Math.round(
                primaryGoal.daysRemaining -
                  primaryGoal.remainingAmount /
                    (primaryGoal.requiredPerDay + dailyCut20),
              )
            : 0;
        return {
          categoryName: cat.name,
          color: cat.color,
          icon: cat.icon,
          spentLast30Days: cat.total30d,
          potentialMonthlySavings: monthlyCut20,
          potentialDailySavings: dailyCut20,
          daysFasterForPrimaryGoal: Math.max(0, extraDaysSavedForGoal),
        };
      });

    return {
      currency,
      goals: formattedGoals,
      recurringExpenses: formattedRecurring,
      dailyBudget: {
        currency,
        status,
        dailySpendingLimit,
        spentToday,
        remainingToday,
        spentThisMonth,
        personalLiquidity,
        personalLiquidityAtStartOfDay,
        protectedReserve,
        daysRemainingInMonth,
        fixedExpensesMonthly,
        fixedExpensesRemaining,
        goalsRequiredPerDay,
        goalsRequiredPerWeek,
        goalsRequiredPerMonth,
        goalsRequiredRemainingInMonth,
        spendableThisMonth,
        totalSavedInGoals,
        totalTargetInActiveGoals,
        activeGoalsCount: activeGoals.length,
        primaryGoalName: primaryGoal?.name ?? null,
      },
      savingSuggestions,
    };
  }

  async createGoal(userId: string, dto: CreateGoalDto, timeZone?: string) {
    const targetAmount = new Prisma.Decimal(dto.targetAmount);
    const currentAmount = new Prisma.Decimal(dto.currentAmount ?? 0);
    const currency = dto.currency ?? Currency.BOB;
    const status = currentAmount.gte(targetAmount)
      ? GoalStatus.COMPLETED
      : GoalStatus.ACTIVE;
    const shouldDeduct = Boolean(dto.deductFromAccount && currentAmount.gt(0));

    const created = await this.prisma.$transaction(async (tx) => {
      if (shouldDeduct) {
        if (!dto.accountId) {
          throw new BadRequestException(
            'Selecciona la cuenta desde donde apartarás el ahorro inicial.',
          );
        }
        const account = await tx.account.findFirst({
          where: { id: dto.accountId, userId },
        });
        if (!account) {
          throw new NotFoundException('Cuenta no encontrada.');
        }
        if (account.isArchived) {
          throw new BadRequestException('No puedes usar una cuenta archivada.');
        }
        if (account.currency !== currency) {
          throw new BadRequestException(
            `El objetivo está en ${currency}, pero "${account.name}" está en ${account.currency}.`,
          );
        }
        if (
          account.type !== AccountType.CREDIT_CARD &&
          account.currentBalance.lt(currentAmount)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: { currentBalance: { decrement: currentAmount } },
        });
      }

      const goal = await tx.goal.create({
        data: {
          userId,
          name: dto.name.trim(),
          targetAmount,
          currentAmount,
          currency,
          targetDate: new Date(dto.targetDate),
          status,
          priority: dto.priority ?? 1,
          icon: dto.icon ?? 'target',
          color: dto.color ?? '#3b82f6',
        },
      });

      if (shouldDeduct && dto.accountId) {
        await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.GOAL_CONTRIBUTION,
            scope: TransactionScope.TRANSFER,
            amount: currentAmount,
            currency,
            accountId: dto.accountId,
            goalId: goal.id,
            description: `Ahorro inicial para objetivo: ${goal.name}`,
          },
        });
      }

      return tx.goal.findUniqueOrThrow({
        where: { id: goal.id },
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
    });

    return this.formatGoal(created, new Date(), timeZone);
  }

  async updateGoal(
    userId: string,
    id: string,
    dto: UpdateGoalDto,
    timeZone?: string,
  ) {
    const existing = await this.prisma.goal.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Objetivo no encontrado.');
    }

    const nextTarget =
      dto.targetAmount !== undefined
        ? new Prisma.Decimal(dto.targetAmount)
        : existing.targetAmount;

    let nextStatus = dto.status ?? existing.status;
    if (dto.status === undefined && !existing.purchasedAt) {
      if (
        existing.currentAmount.gte(nextTarget) &&
        existing.status === GoalStatus.ACTIVE
      ) {
        nextStatus = GoalStatus.COMPLETED;
      } else if (
        existing.currentAmount.lt(nextTarget) &&
        existing.status === GoalStatus.COMPLETED
      ) {
        nextStatus = GoalStatus.ACTIVE;
      }
    }

    const updated = await this.prisma.goal.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.targetAmount !== undefined ? { targetAmount: nextTarget } : {}),
        ...(dto.targetDate !== undefined
          ? { targetDate: new Date(dto.targetDate) }
          : {}),
        status: nextStatus,
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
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

    return this.formatGoal(updated, new Date(), timeZone);
  }

  async contribute(
    userId: string,
    goalId: string,
    dto: ContributeGoalDto,
    timeZone?: string,
  ) {
    const amount = new Prisma.Decimal(dto.amount);
    const shouldDeduct = dto.deductFromAccount !== false;

    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({ where: { id: goalId, userId } });
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }
      if (goal.purchasedAt) {
        throw new BadRequestException(
          'Este objetivo ya fue concretado y comprado.',
        );
      }

      if (shouldDeduct) {
        if (!dto.accountId) {
          throw new BadRequestException(
            'Selecciona la cuenta desde donde apartarás este ahorro (o desactiva "Descontar de una cuenta").',
          );
        }
        const account = await tx.account.findFirst({
          where: { id: dto.accountId, userId },
        });
        if (!account) {
          throw new NotFoundException('Cuenta no encontrada.');
        }
        if (account.isArchived) {
          throw new BadRequestException('No puedes usar una cuenta archivada.');
        }
        if (account.currency !== goal.currency) {
          throw new BadRequestException(
            `El objetivo está en ${goal.currency}, pero "${account.name}" está en ${account.currency}.`,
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
            type: TransactionType.GOAL_CONTRIBUTION,
            scope: TransactionScope.TRANSFER,
            amount,
            currency: goal.currency,
            accountId: account.id,
            goalId: goal.id,
            description: `Ahorro para objetivo: ${goal.name}`,
            notes: dto.notes?.trim() || null,
          },
        });
      }

      const nextAmount = goal.currentAmount.add(amount);
      const nextStatus = nextAmount.gte(goal.targetAmount)
        ? GoalStatus.COMPLETED
        : goal.status;

      const updated = await tx.goal.update({
        where: { id: goal.id },
        data: {
          currentAmount: nextAmount,
          status: nextStatus,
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

      return this.formatGoal(updated, new Date(), timeZone);
    });
  }

  async withdraw(
    userId: string,
    goalId: string,
    dto: WithdrawGoalDto,
    timeZone?: string,
  ) {
    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({
        where: { id: goalId, userId },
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
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }
      if (goal.purchasedAt) {
        throw new BadRequestException(
          'Este objetivo ya fue concretado y comprado.',
        );
      }
      if (goal.currentAmount.lt(amount)) {
        throw new BadRequestException(
          `Solo tienes ${toNumber(goal.currentAmount)} ${goal.currency} ahorrados en este objetivo.`,
        );
      }

      if (dto.returnToOrigin) {
        const { sourceBreakdown } = computeGoalSourceBreakdown(
          goal.transactions,
          toNumber(goal.currentAmount),
          false,
        );

        const totalFromAccounts = round2(
          sourceBreakdown.reduce((sum, b) => sum + b.amount, 0),
        );
        const amountNum = toNumber(amount);
        const toDistribute = round2(Math.min(amountNum, totalFromAccounts));

        if (toDistribute > 0 && sourceBreakdown.length > 0) {
          const allocations: Array<{
            accountId: string;
            accountName: string;
            amount: number;
          }> = [];

          if (toDistribute >= totalFromAccounts) {
            for (const entry of sourceBreakdown) {
              allocations.push({
                accountId: entry.accountId,
                accountName: entry.accountName,
                amount: entry.amount,
              });
            }
          } else {
            let allocated = 0;
            for (let i = 0; i < sourceBreakdown.length; i += 1) {
              const entry = sourceBreakdown[i];
              const share =
                i === sourceBreakdown.length - 1
                  ? round2(Math.max(0, toDistribute - allocated))
                  : round2((entry.amount / totalFromAccounts) * toDistribute);
              allocated = round2(allocated + share);
              if (share > 0) {
                allocations.push({
                  accountId: entry.accountId,
                  accountName: entry.accountName,
                  amount: share,
                });
              }
            }
          }

          for (const alloc of allocations) {
            const account = await tx.account.findFirst({
              where: { id: alloc.accountId, userId },
            });
            if (!account) {
              throw new NotFoundException(
                `La cuenta original "${alloc.accountName}" ya no existe. Elige una cuenta destino manual.`,
              );
            }
            if (account.isArchived) {
              throw new BadRequestException(
                `La cuenta original "${account.name}" está archivada. Restáurala o elige otra cuenta destino.`,
              );
            }
            if (account.currency !== goal.currency) {
              throw new BadRequestException(
                `El objetivo está en ${goal.currency}, pero "${account.name}" está en ${account.currency}.`,
              );
            }

            const decAmt = new Prisma.Decimal(alloc.amount);
            await tx.account.update({
              where: { id: account.id },
              data: { currentBalance: { increment: decAmt } },
            });

            await tx.transaction.create({
              data: {
                userId,
                type: TransactionType.INCOME,
                scope: TransactionScope.TRANSFER,
                amount: decAmt,
                currency: goal.currency,
                accountId: account.id,
                goalId: goal.id,
                description: `Retiro de objetivo: ${goal.name}`,
                notes:
                  dto.notes?.trim() || 'Devuelto a cuenta de origen del ahorro',
              },
            });
          }
        }
      } else if (dto.accountId) {
        const account = await tx.account.findFirst({
          where: { id: dto.accountId, userId },
        });
        if (!account) {
          throw new NotFoundException('Cuenta destino no encontrada.');
        }
        if (account.isArchived) {
          throw new BadRequestException('No puedes devolver dinero a una cuenta archivada.');
        }
        if (account.currency !== goal.currency) {
          throw new BadRequestException(
            `El objetivo está en ${goal.currency}, pero "${account.name}" está en ${account.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: { currentBalance: { increment: amount } },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.INCOME,
            scope: TransactionScope.TRANSFER,
            amount,
            currency: goal.currency,
            accountId: account.id,
            goalId: goal.id,
            description: `Retiro de objetivo: ${goal.name}`,
            notes: dto.notes?.trim() || null,
          },
        });
      }

      const nextAmount = goal.currentAmount.sub(amount);
      const nextStatus =
        goal.status === GoalStatus.COMPLETED && nextAmount.lt(goal.targetAmount)
          ? GoalStatus.ACTIVE
          : goal.status;

      const updated = await tx.goal.update({
        where: { id: goal.id },
        data: {
          currentAmount: nextAmount,
          status: nextStatus,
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

      return this.formatGoal(updated, new Date(), timeZone);
    }, TX_OPTIONS);
  }

  async spend(
    userId: string,
    goalId: string,
    dto: SpendGoalDto,
    timeZone?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({ where: { id: goalId, userId } });
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }
      if (goal.purchasedAt) {
        throw new BadRequestException(
          'Este objetivo ya fue concretado y comprado anteriormente.',
        );
      }
      if (goal.currentAmount.lte(0)) {
        throw new BadRequestException(
          'Este objetivo no tiene dinero ahorrado disponible para usar.',
        );
      }

      const saved = goal.currentAmount;
      const actual =
        dto.actualAmount !== undefined
          ? new Prisma.Decimal(dto.actualAmount)
          : saved;

      let surplusReturned = 0;
      let shortfallPaid = 0;

      if (actual.lt(saved)) {
        const surplus = saved.sub(actual);
        if (dto.accountId) {
          const account = await tx.account.findFirst({
            where: { id: dto.accountId, userId },
          });
          if (!account) {
            throw new NotFoundException('Cuenta destino del sobrante no encontrada.');
          }
          if (account.isArchived) {
            throw new BadRequestException(
              'No puedes devolver el sobrante a una cuenta archivada.',
            );
          }
          if (account.currency !== goal.currency) {
            throw new BadRequestException(
              `El objetivo está en ${goal.currency}, pero "${account.name}" está en ${account.currency}.`,
            );
          }

          await tx.account.update({
            where: { id: account.id },
            data: { currentBalance: { increment: surplus } },
          });

          await tx.transaction.create({
            data: {
              userId,
              type: TransactionType.INCOME,
              scope: TransactionScope.TRANSFER,
              amount: surplus,
              currency: goal.currency,
              accountId: account.id,
              goalId: goal.id,
              description: `Vuelto de objetivo: ${goal.name}`,
              notes:
                dto.notes?.trim() ||
                `Sobrante devuelto tras concretar "${goal.name}" (${toNumber(actual)} ${goal.currency})`,
            },
          });

          surplusReturned = toNumber(surplus);
        }
      } else if (actual.gt(saved)) {
        const shortfall = actual.sub(saved);
        if (!dto.accountId) {
          throw new BadRequestException(
            `El costo supera lo ahorrado por ${toNumber(shortfall)} ${goal.currency}. Selecciona la cuenta para cubrir la diferencia.`,
          );
        }
        const account = await tx.account.findFirst({
          where: { id: dto.accountId, userId },
        });
        if (!account) {
          throw new NotFoundException('Cuenta para cubrir la diferencia no encontrada.');
        }
        if (account.isArchived) {
          throw new BadRequestException('No puedes usar una cuenta archivada.');
        }
        if (account.currency !== goal.currency) {
          throw new BadRequestException(
            `El objetivo está en ${goal.currency}, pero "${account.name}" está en ${account.currency}.`,
          );
        }
        if (
          account.type !== AccountType.CREDIT_CARD &&
          account.currentBalance.lt(shortfall)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${account.name}" para cubrir la diferencia de ${toNumber(shortfall)} ${goal.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: { currentBalance: { decrement: shortfall } },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: TransactionType.EXPENSE,
            scope: TransactionScope.PERSONAL,
            amount: shortfall,
            currency: goal.currency,
            accountId: account.id,
            goalId: goal.id,
            description: `Diferencia compra objetivo: ${goal.name}`,
            notes:
              dto.notes?.trim() ||
              `Diferencia adicional al concretar "${goal.name}"`,
          },
        });

        shortfallPaid = toNumber(shortfall);
      }

      const updated = await tx.goal.update({
        where: { id: goal.id },
        data: {
          currentAmount: new Prisma.Decimal(0),
          spentAmount: actual,
          purchasedAt: new Date(),
          status: GoalStatus.COMPLETED,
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

      return {
        goal: this.formatGoal(updated, new Date(), timeZone),
        savedUsed: toNumber(saved),
        actualAmount: toNumber(actual),
        surplusReturned,
        shortfallPaid,
      };
    });
  }

  async unspend(userId: string, goalId: string, timeZone?: string) {
    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({
        where: { id: goalId, userId },
        include: {
          transactions: {
            include: {
              account: {
                select: {
                  id: true,
                  name: true,
                  currency: true,
                  color: true,
                  type: true,
                  currentBalance: true,
                },
              },
            },
            orderBy: [{ createdAt: 'desc' }],
          },
        },
      });

      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }
      if (!goal.purchasedAt) {
        throw new BadRequestException(
          'Este objetivo no está marcado como comprado.',
        );
      }

      const purchasedMs = goal.purchasedAt.getTime();
      const windowStartMs = purchasedMs - 15_000;
      const actual = goal.spentAmount ?? new Prisma.Decimal(0);

      const settlementTx = goal.transactions.find(
        (t) =>
          t.createdAt.getTime() >= windowStartMs &&
          ((t.type === TransactionType.INCOME &&
            t.scope === TransactionScope.TRANSFER &&
            t.description.startsWith('Vuelto de objetivo:')) ||
            (t.type === TransactionType.EXPENSE &&
              t.scope === TransactionScope.PERSONAL &&
              t.description.startsWith('Diferencia compra objetivo:'))),
      );

      let restoredSaved = actual;
      let reversedNote: string | null = null;

      if (settlementTx) {
        const isSurplus =
          settlementTx.type === TransactionType.INCOME &&
          settlementTx.scope === TransactionScope.TRANSFER;

        if (isSurplus) {
          if (
            settlementTx.account.type !== AccountType.CREDIT_CARD &&
            settlementTx.account.currentBalance.lt(settlementTx.amount)
          ) {
            throw new BadRequestException(
              `No se puede deshacer la compra porque "${settlementTx.account.name}" no tiene saldo suficiente para revertir el vuelto de ${toNumber(settlementTx.amount)} ${goal.currency === Currency.USD ? 'USD' : 'Bs'}.`,
            );
          }
          await tx.account.update({
            where: { id: settlementTx.accountId },
            data: { currentBalance: { decrement: settlementTx.amount } },
          });
          await tx.transaction.delete({ where: { id: settlementTx.id } });
          restoredSaved = actual.add(settlementTx.amount);
          reversedNote = `Se revirtió el vuelto de ${toNumber(settlementTx.amount)} ${goal.currency === Currency.USD ? 'USD' : 'Bs'} en "${settlementTx.account.name}".`;
        } else {
          await tx.account.update({
            where: { id: settlementTx.accountId },
            data: { currentBalance: { increment: settlementTx.amount } },
          });
          await tx.transaction.delete({ where: { id: settlementTx.id } });
          restoredSaved = Prisma.Decimal.max(
            new Prisma.Decimal(0),
            actual.sub(settlementTx.amount),
          );
          reversedNote = `Se devolvió la diferencia de ${toNumber(settlementTx.amount)} ${goal.currency === Currency.USD ? 'USD' : 'Bs'} a "${settlementTx.account.name}".`;
        }
      } else {
        // Compute net contributions in case user spent less without returning surplus to an account
        let netContribs = 0;
        for (const t of goal.transactions) {
          if (t.type === TransactionType.GOAL_CONTRIBUTION) {
            netContribs = round2(netContribs + toNumber(t.amount));
          } else if (
            t.type === TransactionType.INCOME &&
            t.scope === TransactionScope.TRANSFER
          ) {
            netContribs = round2(netContribs - toNumber(t.amount));
          }
        }
        if (netContribs > toNumber(actual)) {
          restoredSaved = new Prisma.Decimal(netContribs);
        }
      }

      const nextStatus = restoredSaved.gte(goal.targetAmount)
        ? GoalStatus.COMPLETED
        : GoalStatus.ACTIVE;

      const updated = await tx.goal.update({
        where: { id: goal.id },
        data: {
          currentAmount: restoredSaved,
          spentAmount: null,
          purchasedAt: null,
          status: nextStatus,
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

      return {
        goal: this.formatGoal(updated, new Date(), timeZone),
        restoredAmount: toNumber(restoredSaved),
        reversedNote,
      };
    }, TX_OPTIONS);
  }

  async removeGoal(
    userId: string,
    goalId: string,
    returnToOrigin = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({
        where: { id: goalId, userId },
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
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }

      let returnedTotal = 0;
      const returnedAccounts: Array<{ accountName: string; amount: number }> =
        [];

      if (returnToOrigin && !goal.purchasedAt && goal.currentAmount.gt(0)) {
        const { sourceBreakdown } = computeGoalSourceBreakdown(
          goal.transactions,
          toNumber(goal.currentAmount),
          false,
        );

        for (const entry of sourceBreakdown) {
          const account = await tx.account.findFirst({
            where: { id: entry.accountId, userId },
          });
          if (!account || account.isArchived) {
            throw new BadRequestException(
              `No se puede devolver automáticamente a "${entry.accountName}" porque fue archivada o eliminada. Usa primero "Retirar a cuenta" hacia una cuenta activa.`,
            );
          }

          const decAmt = new Prisma.Decimal(entry.amount);
          await tx.account.update({
            where: { id: account.id },
            data: { currentBalance: { increment: decAmt } },
          });

          await tx.transaction.create({
            data: {
              userId,
              type: TransactionType.INCOME,
              scope: TransactionScope.TRANSFER,
              amount: decAmt,
              currency: goal.currency,
              accountId: account.id,
              goalId: null,
              description: `Ahorro devuelto (objetivo eliminado): ${goal.name}`,
              notes: 'Devuelto automáticamente a su cuenta de origen',
            },
          });

          returnedTotal = round2(returnedTotal + entry.amount);
          returnedAccounts.push({
            accountName: account.name,
            amount: entry.amount,
          });
        }
      }

      await tx.goal.delete({ where: { id: goalId } });
      return {
        deleted: true,
        id: goalId,
        returnedTotal,
        returnedAccounts,
      };
    }, TX_OPTIONS);
  }

  // ==========================================
  // SERVICIOS Y GASTOS FIJOS / VARIABLES
  // ==========================================

  async createRecurring(
    userId: string,
    dto: CreateRecurringExpenseDto,
    timeZone?: string,
  ) {
    const tz = getTimeZoneBoundaries(timeZone);
    const dayOfMonth = dto.dayOfMonth ?? 5;
    const nextDueDate = dto.nextDueDate
      ? new Date(dto.nextDueDate)
      : buildMonthlyDueDate(tz.localYear, tz.localMonth, dayOfMonth, tz.timeZone);

    const created = await this.prisma.recurringExpense.create({
      data: {
        userId,
        name: dto.name.trim(),
        amount: new Prisma.Decimal(dto.amount),
        billingType: dto.billingType ?? 'FIXED',
        currency: dto.currency ?? Currency.BOB,
        dayOfMonth,
        nextDueDate,
        paymentUrl: sanitizePaymentUrl(dto.paymentUrl),
        isAutoDebit: dto.isAutoDebit ?? false,
        serviceDetails: encryptServiceDetailsForStorage(
          dto.serviceDetails,
        ) as unknown as Prisma.InputJsonValue,
        notes: dto.notes?.trim() || null,
        categoryId: dto.categoryId ?? null,
        accountId: dto.accountId ?? null,
        isActive: true,
      },
    });

    return {
      ...created,
      amount: toNumber(created.amount),
      lastPaidAmount:
        created.lastPaidAmount !== null
          ? toNumber(created.lastPaidAmount)
          : null,
      serviceDetails: parseServiceDetails(created.serviceDetails),
    };
  }

  async updateRecurring(
    userId: string,
    id: string,
    dto: UpdateRecurringExpenseDto,
    timeZone?: string,
  ) {
    const existing = await this.prisma.recurringExpense.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Servicio / gasto fijo no encontrado.');
    }

    let syncedNextDueDate: Date | undefined = undefined;
    if (dto.nextDueDate !== undefined) {
      syncedNextDueDate = new Date(dto.nextDueDate);
    } else if (
      dto.dayOfMonth !== undefined &&
      dto.dayOfMonth !== existing.dayOfMonth
    ) {
      const tz = timeZone || 'America/La_Paz';
      const parts = getWallClockParts(existing.nextDueDate, tz);
      syncedNextDueDate = buildMonthlyDueDate(
        parts.year,
        parts.month,
        dto.dayOfMonth,
        tz,
      );
    }

    const updated = await this.prisma.recurringExpense.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.amount !== undefined
          ? { amount: new Prisma.Decimal(dto.amount) }
          : {}),
        ...(dto.billingType !== undefined
          ? { billingType: dto.billingType }
          : {}),
        ...(dto.dayOfMonth !== undefined ? { dayOfMonth: dto.dayOfMonth } : {}),
        ...(syncedNextDueDate !== undefined
          ? { nextDueDate: syncedNextDueDate }
          : {}),
        ...(dto.paymentUrl !== undefined
          ? { paymentUrl: sanitizePaymentUrl(dto.paymentUrl) }
          : {}),
        ...(dto.isAutoDebit !== undefined
          ? { isAutoDebit: dto.isAutoDebit }
          : {}),
        ...(dto.serviceDetails !== undefined
          ? {
              serviceDetails: encryptServiceDetailsForStorage(
                dto.serviceDetails,
              ) as unknown as Prisma.InputJsonValue,
            }
          : {}),
        ...(dto.accountId !== undefined
          ? { accountId: dto.accountId || null }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes ? dto.notes.trim() : null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    return {
      ...updated,
      amount: toNumber(updated.amount),
      lastPaidAmount:
        updated.lastPaidAmount !== null
          ? toNumber(updated.lastPaidAmount)
          : null,
      serviceDetails: parseServiceDetails(updated.serviceDetails),
    };
  }

  async payRecurring(
    userId: string,
    id: string,
    dto: PayRecurringExpenseDto,
    timeZone?: string,
  ) {
    const monthsCovered = dto.monthsCovered ?? 1;
    const paidAmount = new Prisma.Decimal(dto.amount);
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const tz = getTimeZoneBoundaries(timeZone, paidAt);
    const alreadyRecorded = Boolean(dto.alreadyRecorded);

    if (alreadyRecorded) {
      const bill = await this.prisma.recurringExpense.findFirst({
        where: { id, userId },
      });
      if (!bill) {
        throw new NotFoundException('Servicio o pago fijo no encontrado.');
      }

      const nextDueDate = addMonthsPreservingDay(
        bill.nextDueDate,
        monthsCovered,
        bill.dayOfMonth,
        tz.timeZone,
      );

      const updatedBill = await this.prisma.recurringExpense.update({
        where: { id: bill.id },
        data: {
          nextDueDate,
          lastPaidAt: paidAt,
          lastPaidAmount: paidAmount,
        },
      });

      return {
        bill: {
          ...updatedBill,
          amount: toNumber(updatedBill.amount),
          lastPaidAmount:
            updatedBill.lastPaidAmount !== null
              ? toNumber(updatedBill.lastPaidAmount)
              : null,
          serviceDetails: parseServiceDetails(updatedBill.serviceDetails),
        },
        transactionId: null,
        paidAmount: toNumber(paidAmount),
        monthsCovered,
        reconciledOnly: true,
      };
    }

    if (!dto.accountId) {
      throw new BadRequestException('Selecciona la cuenta con la que pagaste.');
    }

    const safeReceiptUrl = sanitizeReceiptPaths(userId, dto.receiptUrl);

    return this.prisma.$transaction(async (tx) => {
      const [bill, account] = await Promise.all([
        tx.recurringExpense.findFirst({ where: { id, userId } }),
        tx.account.findFirst({ where: { id: dto.accountId, userId } }),
      ]);

      if (!bill) {
        throw new NotFoundException('Servicio o pago fijo no encontrado.');
      }
      if (!account) {
        throw new NotFoundException('La cuenta seleccionada no existe.');
      }
      if (account.isArchived) {
        throw new BadRequestException('La cuenta seleccionada está archivada.');
      }
      if (account.currency !== bill.currency) {
        throw new BadRequestException(
          `El servicio está en ${bill.currency}, selecciona una cuenta en ${bill.currency}.`,
        );
      }
      if (
        account.type !== AccountType.CREDIT_CARD &&
        account.currentBalance.lt(paidAmount)
      ) {
        throw new BadRequestException(
          `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
        );
      }

      // Resolve category (explicit -> saved on bill -> user's "Servicios" expense category)
      let resolvedCategoryId = dto.categoryId ?? bill.categoryId ?? null;
      if (!resolvedCategoryId) {
        const servicesCat = await tx.category.findFirst({
          where: {
            userId,
            type: CategoryType.EXPENSE,
            name: { in: ['Servicios', 'Casa', 'Otros Gastos'] },
          },
          orderBy: { name: 'desc' },
          select: { id: true },
        });
        resolvedCategoryId = servicesCat?.id ?? null;
      }

      // Advance nextDueDate by monthsCovered from the current unpaid due date
      const nextDueDate = addMonthsPreservingDay(
        bill.nextDueDate,
        monthsCovered,
        bill.dayOfMonth,
        tz.timeZone,
      );

      const monthsTag =
        monthsCovered > 1 ? ` (${monthsCovered} meses)` : '';

      const [, transaction, updatedBill] = await Promise.all([
        tx.account.update({
          where: { id: account.id },
          data: { currentBalance: { decrement: paidAmount } },
        }),
        tx.transaction.create({
          data: {
            userId,
            type: TransactionType.EXPENSE,
            scope: TransactionScope.PERSONAL,
            amount: paidAmount,
            currency: bill.currency,
            accountId: account.id,
            categoryId: resolvedCategoryId,
            description: `Pago ${bill.name}${monthsTag}`,
            notes:
              dto.notes?.trim() ||
              (bill.billingType === 'VARIABLE'
                ? `Consumo real pagado (estimado ${toNumber(bill.amount)} ${bill.currency}/mes)`
                : null),
            receiptUrl: safeReceiptUrl,
            date: paidAt,
          },
        }),
        tx.recurringExpense.update({
          where: { id: bill.id },
          data: {
            nextDueDate,
            lastPaidAt: paidAt,
            lastPaidAmount: paidAmount,
            accountId: account.id,
            ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
          },
        }),
      ]);

      return {
        bill: {
          ...updatedBill,
          amount: toNumber(updatedBill.amount),
          lastPaidAmount:
            updatedBill.lastPaidAmount !== null
              ? toNumber(updatedBill.lastPaidAmount)
              : null,
          serviceDetails: parseServiceDetails(updatedBill.serviceDetails),
        },
        transactionId: transaction.id,
        paidAmount: toNumber(paidAmount),
        monthsCovered,
      };
    }, TX_OPTIONS);
  }

  async removeRecurring(userId: string, id: string) {
    const existing = await this.prisma.recurringExpense.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Gasto fijo no encontrado.');
    }
    await this.prisma.recurringExpense.delete({ where: { id } });
    return { deleted: true, id };
  }
}
