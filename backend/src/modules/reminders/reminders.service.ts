import { Injectable, NotFoundException } from '@nestjs/common';
import { DebtStatus, DebtType, Prisma, ReminderRepeat } from '@prisma/client';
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
  kind: 'BILL' | 'DEBT_PAYABLE' | 'DEBT_RECEIVABLE';
  title: string;
  subtitle: string;
  dueDate: Date;
  daysUntilDue: number;
  isOverdue: boolean;
  amount: number;
  currency: string;
  href: '/bills' | '/debts';
}

@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, timeZone?: string) {
    const now = new Date();
    const tz = getTimeZoneBoundaries(timeZone, now);
    const todayUtcMs = Date.UTC(tz.localYear, tz.localMonth - 1, tz.localDay);
    const soonCutoff = new Date(now.getTime() + 4 * 86_400_000);

    const [items, upcomingBills, upcomingDebts] = await Promise.all([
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
    const created = await this.prisma.reminder.create({
      data: {
        userId,
        title: dto.title.trim(),
        notes: dto.notes?.trim() || null,
        remindAt: new Date(dto.remindAt),
        repeat: dto.repeat ?? ReminderRepeat.ONCE,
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
