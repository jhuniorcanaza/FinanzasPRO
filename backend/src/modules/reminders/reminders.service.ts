import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CategoryType,
  DebtStatus,
  DebtType,
  GoalStatus,
  Prisma,
  ReminderRepeat,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import {
  getTimeZoneBoundaries,
  getWallClockParts,
} from '../../common/utils/timezone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateReminderDto, UpdateReminderDto } from './dto/reminder.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function advanceReminderDate(
  current: Date,
  repeat: ReminderRepeat,
  now: Date,
): Date {
  const next = new Date(current.getTime());
  if (repeat === ReminderRepeat.ONCE) return next;

  let guard = 0;
  while (next <= now && guard < 400) {
    if (repeat === ReminderRepeat.DAILY) {
      next.setDate(next.getDate() + 1);
    } else if (repeat === ReminderRepeat.WEEKLY) {
      next.setDate(next.getDate() + 7);
    } else if (repeat === ReminderRepeat.MONTHLY) {
      next.setMonth(next.getMonth() + 1);
    }
    guard += 1;
  }
  return next;
}

export interface AutoReminderAlert {
  id: string;
  kind:
    | 'BILL'
    | 'DEBT_PAYABLE'
    | 'DEBT_RECEIVABLE'
    | 'BUDGET_EXCEEDED'
    | 'BUDGET_WARNING'
    | 'GOAL_DUE';
  title: string;
  subtitle: string;
  dueDate: Date;
  daysUntilDue: number;
  isOverdue: boolean;
  amount: number;
  currency: string;
  href: '/bills' | '/debts' | '/categories' | '/goals';
  actionLabel: string;
}

@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, timeZone?: string) {
    const now = new Date();
    const tz = getTimeZoneBoundaries(timeZone, now);
    const todayUtcMs = Date.UTC(tz.localYear, tz.localMonth - 1, tz.localDay);
    const soonCutoff = new Date(now.getTime() + 4 * 86_400_000);
    const goalSoonCutoff = new Date(now.getTime() + 8 * 86_400_000);

    const [
      items,
      upcomingBills,
      upcomingDebts,
      budgetedCategories,
      monthExpensesByCat,
      upcomingGoals,
    ] = await Promise.all([
      this.prisma.reminder.findMany({
        where: { userId },
        orderBy: [{ isEnabled: 'desc' }, { remindAt: 'asc' }],
      }),
      this.prisma.recurringExpense.findMany({
        where: {
          userId,
          isActive: true,
          nextDueDate: { lte: soonCutoff },
        },
        orderBy: { nextDueDate: 'asc' },
      }),
      this.prisma.debt.findMany({
        where: {
          userId,
          status: DebtStatus.OPEN,
          dueDate: { not: null, lte: soonCutoff },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.category.findMany({
        where: {
          userId,
          type: CategoryType.EXPENSE,
          monthlyBudget: { not: null },
        },
      }),
      this.prisma.transaction.groupBy({
        by: ['categoryId', 'currency'],
        where: {
          userId,
          type: TransactionType.EXPENSE,
          scope: TransactionScope.PERSONAL,
          categoryId: { not: null },
          date: { gte: tz.startOfMonth, lte: tz.endOfToday },
        },
        _sum: { amount: true },
      }),
      this.prisma.goal.findMany({
        where: {
          userId,
          status: GoalStatus.ACTIVE,
          targetDate: { lte: goalSoonCutoff },
        },
        orderBy: { targetDate: 'asc' },
      }),
    ]);

    const formatted = items.map((r) => ({
      ...r,
      isDue: r.isEnabled && r.remindAt <= now,
    }));

    const autoAlerts: AutoReminderAlert[] = [];

    // 1. Automatic alerts for Basic Services & Fixed/Variable Bills
    for (const bill of upcomingBills) {
      const due = getWallClockParts(bill.nextDueDate, tz.timeZone);
      const dueUtcMs = Date.UTC(due.year, due.month - 1, due.day);
      const daysUntilDue = Math.round((dueUtcMs - todayUtcMs) / 86_400_000);
      if (daysUntilDue > 3) continue;

      const monthDiff =
        (tz.localYear - due.year) * 12 + (tz.localMonth - due.month);
      const unpaidMonths = monthDiff < 0 ? 0 : monthDiff + 1;
      const baseAmount = toNumber(bill.amount);
      const estTotal = Number((baseAmount * Math.max(1, unpaidMonths)).toFixed(2));
      const curLabel = bill.currency === 'USD' ? 'USD' : 'Bs';
      const varPrefix = bill.billingType === 'VARIABLE' ? '~' : '';

      let whenLabel = '';
      if (daysUntilDue < 0) {
        whenLabel =
          unpaidMonths > 1
            ? `${unpaidMonths} meses acumulados (vencido hace ${Math.abs(daysUntilDue)} d)`
            : `Vencido hace ${Math.abs(daysUntilDue)} ${Math.abs(daysUntilDue) === 1 ? 'día' : 'días'}`;
      } else if (daysUntilDue === 0) {
        whenLabel = 'Vence hoy';
      } else {
        whenLabel = `Vence en ${daysUntilDue} ${daysUntilDue === 1 ? 'día' : 'días'}`;
      }

      autoAlerts.push({
        id: `auto-bill-${bill.id}`,
        kind: 'BILL',
        title: `Pagar servicio: ${bill.name}`,
        subtitle: `${whenLabel} · ${varPrefix}${estTotal} ${curLabel}`,
        dueDate: bill.nextDueDate,
        daysUntilDue,
        isOverdue: daysUntilDue < 0,
        amount: estTotal,
        currency: bill.currency,
        href: '/bills',
        actionLabel: 'Ir a pagar',
      });
    }

    // 2. Automatic alerts for Open Debts & Loans with due dates
    for (const debt of upcomingDebts) {
      if (!debt.dueDate) continue;
      const remaining = Number(
        Math.max(0, toNumber(debt.totalAmount) - toNumber(debt.paidAmount)).toFixed(2),
      );
      if (remaining <= 0) continue;

      const due = getWallClockParts(debt.dueDate, tz.timeZone);
      const dueUtcMs = Date.UTC(due.year, due.month - 1, due.day);
      const daysUntilDue = Math.round((dueUtcMs - todayUtcMs) / 86_400_000);
      if (daysUntilDue > 3) continue;

      const curLabel = debt.currency === 'USD' ? 'USD' : 'Bs';
      const isPayable = debt.type === DebtType.PAYABLE;
      const whenLabel =
        daysUntilDue < 0
          ? `Vencida hace ${Math.abs(daysUntilDue)} ${Math.abs(daysUntilDue) === 1 ? 'día' : 'días'}`
          : daysUntilDue === 0
            ? 'Vence hoy'
            : `Vence en ${daysUntilDue} ${daysUntilDue === 1 ? 'día' : 'días'}`;

      autoAlerts.push({
        id: `auto-debt-${debt.id}`,
        kind: isPayable ? 'DEBT_PAYABLE' : 'DEBT_RECEIVABLE',
        title: isPayable
          ? `Deuda por pagar: ${debt.personName}`
          : `Cobro pendiente: ${debt.personName}`,
        subtitle: `${whenLabel} · Pendiente ${remaining} ${curLabel}`,
        dueDate: debt.dueDate,
        daysUntilDue,
        isOverdue: daysUntilDue < 0,
        amount: remaining,
        currency: debt.currency,
        href: '/debts',
        actionLabel: isPayable ? 'Ir a pagar' : 'Ir a cobrar',
      });
    }

    // 3. Automatic alerts for Monthly Category Budgets (>= 80% or >= 100%)
    const spentByCatKey = new Map<string, number>();
    for (const row of monthExpensesByCat) {
      if (!row.categoryId) continue;
      spentByCatKey.set(
        `${row.categoryId}:${row.currency}`,
        toNumber(row._sum.amount),
      );
    }

    for (const cat of budgetedCategories) {
      const limit = toNumber(cat.monthlyBudget);
      if (limit <= 0) continue;
      const spent = spentByCatKey.get(`${cat.id}:${cat.budgetCurrency}`) ?? 0;
      const pct = Math.round((spent / limit) * 100);
      if (pct < 80) continue;

      const isExceeded = pct >= 100;
      const curLabel = cat.budgetCurrency === 'USD' ? 'USD' : 'Bs';
      autoAlerts.push({
        id: `auto-budget-${cat.id}-${isExceeded ? 'over' : 'warn'}`,
        kind: isExceeded ? 'BUDGET_EXCEEDED' : 'BUDGET_WARNING',
        title: isExceeded
          ? `Presupuesto excedido: ${cat.name}`
          : `Presupuesto al ${pct}%: ${cat.name}`,
        subtitle: `Gastaste ${spent} de ${limit} ${curLabel} este mes (${pct}%)`,
        dueDate: now,
        daysUntilDue: isExceeded ? -1 : 0,
        isOverdue: isExceeded,
        amount: spent,
        currency: cat.budgetCurrency,
        href: '/categories',
        actionLabel: 'Revisar tope',
      });
    }

    // 4. Automatic alerts for Active Savings Goals reaching target date (<= 7 days)
    for (const goal of upcomingGoals) {
      const remaining = Number(
        Math.max(
          0,
          toNumber(goal.targetAmount) - toNumber(goal.currentAmount),
        ).toFixed(2),
      );
      if (remaining <= 0) continue;

      const due = getWallClockParts(goal.targetDate, tz.timeZone);
      const dueUtcMs = Date.UTC(due.year, due.month - 1, due.day);
      const daysUntilDue = Math.round((dueUtcMs - todayUtcMs) / 86_400_000);
      if (daysUntilDue > 7) continue;

      const curLabel = goal.currency === 'USD' ? 'USD' : 'Bs';
      const whenLabel =
        daysUntilDue < 0
          ? `Fecha objetivo alcanzada hace ${Math.abs(daysUntilDue)} d`
          : daysUntilDue === 0
            ? 'Tu fecha objetivo es hoy'
            : `Faltan ${daysUntilDue} ${daysUntilDue === 1 ? 'día' : 'días'} para tu meta`;

      autoAlerts.push({
        id: `auto-goal-${goal.id}`,
        kind: 'GOAL_DUE',
        title: `Objetivo: ${goal.name}`,
        subtitle: `${whenLabel} · Faltan ${remaining} ${curLabel}`,
        dueDate: goal.targetDate,
        daysUntilDue,
        isOverdue: daysUntilDue < 0,
        amount: remaining,
        currency: goal.currency,
        href: '/goals',
        actionLabel: 'Ir a objetivo',
      });
    }

    autoAlerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

    const manualDueCount = formatted.filter((r) => r.isDue).length;

    return {
      items: formatted,
      autoAlerts,
      manualDueCount,
      autoDueCount: autoAlerts.length,
      dueCount: manualDueCount + autoAlerts.length,
    };
  }

  async create(userId: string, dto: CreateReminderDto) {
    const cleanTitle = dto.title.trim();
    const repeat = dto.repeat ?? ReminderRepeat.ONCE;
    const remindAt = new Date(dto.remindAt);

    // Prevent duplicate reminders with identical title + repeat for the same user
    const existing = await this.prisma.reminder.findFirst({
      where: {
        userId,
        repeat,
        title: { equals: cleanTitle, mode: 'insensitive' },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing) {
      const updated = await this.prisma.reminder.update({
        where: { id: existing.id },
        data: {
          title: cleanTitle,
          notes: dto.notes?.trim() ?? existing.notes,
          remindAt,
          isEnabled: dto.isEnabled ?? true,
        },
      });
      return {
        ...updated,
        isDue: updated.isEnabled && updated.remindAt <= new Date(),
      };
    }

    const created = await this.prisma.reminder.create({
      data: {
        userId,
        title: cleanTitle,
        notes: dto.notes?.trim() || null,
        remindAt,
        repeat,
        isEnabled: dto.isEnabled ?? true,
      },
    });
    return {
      ...created,
      isDue: created.isEnabled && created.remindAt <= new Date(),
    };
  }

  async update(userId: string, id: string, dto: UpdateReminderDto) {
    const existing = await this.prisma.reminder.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Recordatorio no encontrado.');
    }

    const updated = await this.prisma.reminder.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes ? dto.notes.trim() : null }
          : {}),
        ...(dto.remindAt !== undefined
          ? { remindAt: new Date(dto.remindAt) }
          : {}),
        ...(dto.repeat !== undefined ? { repeat: dto.repeat } : {}),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
      },
    });

    return {
      ...updated,
      isDue: updated.isEnabled && updated.remindAt <= new Date(),
    };
  }

  async acknowledge(userId: string, id: string) {
    const existing = await this.prisma.reminder.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Recordatorio no encontrado.');
    }

    const now = new Date();
    const isOnce = existing.repeat === ReminderRepeat.ONCE;
    const nextDate = isOnce
      ? existing.remindAt
      : advanceReminderDate(existing.remindAt, existing.repeat, now);

    const updated = await this.prisma.reminder.update({
      where: { id },
      data: {
        lastAcknowledgedAt: now,
        remindAt: nextDate,
        ...(isOnce ? { isEnabled: false } : {}),
      },
    });

    return {
      ...updated,
      isDue: false,
    };
  }

  async remove(userId: string, id: string) {
    const existing = await this.prisma.reminder.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Recordatorio no encontrado.');
    }
    await this.prisma.reminder.delete({ where: { id } });
    return { deleted: true, id };
  }
}
