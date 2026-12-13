import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  Currency,
  GoalStatus,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { getTimeZoneBoundaries } from '../../common/utils/timezone.util';
import { ContributeGoalDto, WithdrawGoalDto } from './dto/goal-movement.dto';
import { CreateGoalDto, UpdateGoalDto } from './dto/goal.dto';
import {
  CreateRecurringExpenseDto,
  UpdateRecurringExpenseDto,
} from './dto/recurring-expense.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

@Injectable()
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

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
  ) {
    const targetAmount = toNumber(goal.targetAmount);
    const currentAmount = toNumber(goal.currentAmount);
    const remainingAmount = round2(Math.max(0, targetAmount - currentAmount));
    const progressPercent =
      targetAmount > 0
        ? Math.min(100, Number(((currentAmount / targetAmount) * 100).toFixed(1)))
        : 0;

    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    const targetDay = new Date(
      goal.targetDate.getFullYear(),
      goal.targetDate.getMonth(),
      goal.targetDate.getDate(),
      23,
      59,
      59,
      999,
    );

    const diffDays = Math.ceil(
      (targetDay.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24),
    );
    const isOverdue =
      diffDays <= 0 &&
      goal.status === GoalStatus.ACTIVE &&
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

    return {
      id: goal.id,
      name: goal.name,
      targetAmount,
      currentAmount,
      remainingAmount,
      progressPercent,
      currency: goal.currency,
      targetDate: goal.targetDate,
      status: goal.status,
      priority: goal.priority,
      icon: goal.icon,
      color: goal.color,
      daysRemaining,
      isOverdue,
      requiredPerDay,
      requiredPerWeek,
      requiredPerMonth,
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
      localDay,
      daysRemainingInMonth,
      startOfToday,
      endOfToday,
      startOfMonth,
      last30DaysStart,
    } = getTimeZoneBoundaries(timeZone, now);

    const [goals, recurringExpenses, personalAccounts, recentPersonalExpenses] =
      await Promise.all([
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
          orderBy: [{ isActive: 'desc' }, { dayOfMonth: 'asc' }],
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
      ]);

    const formattedGoals = goals.map((g) => this.formatGoal(g, now));
    const activeGoals = formattedGoals.filter(
      (g) => g.status === GoalStatus.ACTIVE && g.remainingAmount > 0,
    );

    const formattedRecurring = recurringExpenses.map((r) => ({
      id: r.id,
      name: r.name,
      amount: toNumber(r.amount),
      currency: r.currency,
      dayOfMonth: r.dayOfMonth,
      isActive: r.isActive,
      isPendingThisMonth: r.isActive && r.dayOfMonth >= localDay,
    }));

    const fixedExpensesMonthly = round2(
      formattedRecurring
        .filter((r) => r.isActive)
        .reduce((sum, r) => sum + r.amount, 0),
    );
    const fixedExpensesRemaining = round2(
      formattedRecurring
        .filter((r) => r.isPendingThisMonth)
        .reduce((sum, r) => sum + r.amount, 0),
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

    for (const tx of recentPersonalExpenses) {
      const amt = toNumber(tx.amount);
      if (tx.date >= startOfToday && tx.date <= endOfToday) {
        spentToday += amt;
      }
      if (tx.date >= startOfMonth) {
        spentThisMonth += amt;
      }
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

    // Start-of-day liquidity prevents double-counting today's spending
    const personalLiquidityAtStartOfDay = round2(personalLiquidity + spentToday);
    const spendableThisMonth = round2(
      Math.max(
        0,
        personalLiquidityAtStartOfDay -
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

  async createGoal(userId: string, dto: CreateGoalDto) {
    const targetAmount = new Prisma.Decimal(dto.targetAmount);
    const currentAmount = new Prisma.Decimal(dto.currentAmount ?? 0);
    const status = currentAmount.gte(targetAmount)
      ? GoalStatus.COMPLETED
      : GoalStatus.ACTIVE;

    const created = await this.prisma.goal.create({
      data: {
        userId,
        name: dto.name.trim(),
        targetAmount,
        currentAmount,
        currency: dto.currency ?? Currency.BOB,
        targetDate: new Date(dto.targetDate),
        status,
        priority: dto.priority ?? 1,
        icon: dto.icon ?? 'target',
        color: dto.color ?? '#3b82f6',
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

    return this.formatGoal(created, new Date());
  }

  async updateGoal(userId: string, id: string, dto: UpdateGoalDto) {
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
    if (
      dto.status === undefined &&
      existing.currentAmount.gte(nextTarget) &&
      existing.status === GoalStatus.ACTIVE
    ) {
      nextStatus = GoalStatus.COMPLETED;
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

    return this.formatGoal(updated, new Date());
  }

  async contribute(userId: string, goalId: string, dto: ContributeGoalDto) {
    const amount = new Prisma.Decimal(dto.amount);
    const shouldDeduct = dto.deductFromAccount !== false;

    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({ where: { id: goalId, userId } });
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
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

      return this.formatGoal(updated, new Date());
    });
  }

  async withdraw(userId: string, goalId: string, dto: WithdrawGoalDto) {
    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const goal = await tx.goal.findFirst({ where: { id: goalId, userId } });
      if (!goal) {
        throw new NotFoundException('Objetivo no encontrado.');
      }
      if (goal.currentAmount.lt(amount)) {
        throw new BadRequestException(
          `Solo tienes ${toNumber(goal.currentAmount)} ${goal.currency} ahorrados en este objetivo.`,
        );
      }

      if (dto.accountId) {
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

      return this.formatGoal(updated, new Date());
    });
  }

  async removeGoal(userId: string, goalId: string) {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId },
    });
    if (!goal) {
      throw new NotFoundException('Objetivo no encontrado.');
    }

    await this.prisma.goal.delete({ where: { id: goalId } });
    return { deleted: true, id: goalId };
  }

  // ==========================================
  // GASTOS FIJOS RECURRENTES
  // ==========================================

  async createRecurring(userId: string, dto: CreateRecurringExpenseDto) {
    const created = await this.prisma.recurringExpense.create({
      data: {
        userId,
        name: dto.name.trim(),
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency ?? Currency.BOB,
        dayOfMonth: dto.dayOfMonth ?? 1,
        categoryId: dto.categoryId ?? null,
        accountId: dto.accountId ?? null,
        isActive: true,
      },
    });

    return {
      ...created,
      amount: toNumber(created.amount),
    };
  }

  async updateRecurring(
    userId: string,
    id: string,
    dto: UpdateRecurringExpenseDto,
  ) {
    const existing = await this.prisma.recurringExpense.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Gasto fijo no encontrado.');
    }

    const updated = await this.prisma.recurringExpense.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.amount !== undefined
          ? { amount: new Prisma.Decimal(dto.amount) }
          : {}),
        ...(dto.dayOfMonth !== undefined ? { dayOfMonth: dto.dayOfMonth } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    return {
      ...updated,
      amount: toNumber(updated.amount),
    };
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
