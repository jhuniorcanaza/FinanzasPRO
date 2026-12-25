import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  Currency,
  Debt,
  DebtStatus,
  DebtType,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { diffCalendarDaysInTimeZone } from '../../common/utils/timezone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDebtDto, PayDebtDto, UpdateDebtDto } from './dto/debt.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

@Injectable()
export class DebtsService {
  constructor(private readonly prisma: PrismaService) {}

  private formatDebt(d: Debt, now: Date, timeZone?: string) {
    const total = toNumber(d.totalAmount);
    const paid = toNumber(d.paidAmount);
    const remaining = Number(Math.max(0, total - paid).toFixed(2));
    const progressPercent =
      total > 0 ? Math.min(100, Number(((paid / total) * 100).toFixed(1))) : 0;

    let daysUntilDue: number | null = null;
    if (d.dueDate) {
      daysUntilDue = diffCalendarDaysInTimeZone(d.dueDate, now, timeZone);
    }
    const isOverdue =
      d.status === DebtStatus.OPEN &&
      remaining > 0 &&
      daysUntilDue !== null &&
      daysUntilDue < 0;
    const overdueDays = isOverdue && daysUntilDue !== null ? Math.abs(daysUntilDue) : 0;

    return {
      id: d.id,
      personName: d.personName,
      type: d.type,
      totalAmount: total,
      paidAmount: paid,
      remainingAmount: remaining,
      progressPercent,
      currency: d.currency,
      dueDate: d.dueDate,
      daysUntilDue,
      isOverdue,
      overdueDays,
      status: d.status,
      notes: d.notes,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  }

  async findAll(
    userId: string,
    query: { status?: 'ALL' | DebtStatus; currency?: Currency },
    timeZone?: string,
  ) {
    const currency = query.currency ?? Currency.BOB;
    const now = new Date();
    const all = await this.prisma.debt.findMany({
      where: { userId, currency },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
    });

    let totalReceivableOpen = 0;
    let totalPayableOpen = 0;

    const formattedAll = all.map((d) => {
      const formatted = this.formatDebt(d, now, timeZone);
      if (d.status === DebtStatus.OPEN) {
        if (d.type === DebtType.RECEIVABLE) {
          totalReceivableOpen += formatted.remainingAmount;
        } else {
          totalPayableOpen += formatted.remainingAmount;
        }
      }
      return formatted;
    });

    const filtered =
      query.status && query.status !== 'ALL'
        ? formattedAll.filter((d) => d.status === query.status)
        : formattedAll;

    return {
      items: filtered,
      summary: {
        currency,
        totalReceivableOpen: Number(totalReceivableOpen.toFixed(2)),
        totalPayableOpen: Number(totalPayableOpen.toFixed(2)),
        netPosition: Number(
          (totalReceivableOpen - totalPayableOpen).toFixed(2),
        ),
        openCount: formattedAll.filter((d) => d.status === DebtStatus.OPEN)
          .length,
        overdueCount: formattedAll.filter((d) => d.isOverdue).length,
      },
    };
  }

  async create(userId: string, dto: CreateDebtDto, timeZone?: string) {
    const total = new Prisma.Decimal(dto.totalAmount);
    const paid = new Prisma.Decimal(dto.paidAmount ?? 0);
    const currency = dto.currency ?? Currency.BOB;
    if (paid.gt(total)) {
      throw new BadRequestException(
        'El monto ya pagado no puede superar el total de la deuda.',
      );
    }

    const netPrincipal = total.sub(paid);
    const shouldAffectAccount = Boolean(dto.affectAccount) && netPrincipal.gt(0);

    const created = await this.prisma.$transaction(async (tx) => {
      if (shouldAffectAccount) {
        if (!dto.accountId) {
          throw new BadRequestException(
            'Selecciona la cuenta donde se refleja el préstamo/deuda.',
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
            `La deuda está en ${currency}, pero "${account.name}" está en ${account.currency}.`,
          );
        }

        const isLending = dto.type === DebtType.RECEIVABLE;
        if (
          isLending &&
          account.type !== AccountType.CREDIT_CARD &&
          account.currentBalance.lt(netPrincipal)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: {
            currentBalance: isLending
              ? { decrement: netPrincipal }
              : { increment: netPrincipal },
          },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: isLending ? TransactionType.EXPENSE : TransactionType.INCOME,
            scope: TransactionScope.TRANSFER,
            amount: netPrincipal,
            currency,
            accountId: account.id,
            description: isLending
              ? `Préstamo otorgado a ${dto.personName.trim()}`
              : `Préstamo recibido de ${dto.personName.trim()}`,
            notes: dto.notes?.trim() || null,
          },
        });
      }

      return tx.debt.create({
        data: {
          userId,
          personName: dto.personName.trim(),
          type: dto.type,
          totalAmount: total,
          paidAmount: paid,
          currency,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          status: paid.gte(total) ? DebtStatus.PAID : DebtStatus.OPEN,
          notes: dto.notes?.trim() || null,
        },
      });
    });

    return this.formatDebt(created, new Date(), timeZone);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateDebtDto,
    timeZone?: string,
  ) {
    const existing = await this.prisma.debt.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Registro de deuda no encontrado.');
    }

    if (
      dto.type !== undefined &&
      dto.type !== existing.type &&
      existing.paidAmount.gt(0)
    ) {
      throw new BadRequestException(
        'No puedes cambiar el tipo (Me deben / Yo debo) de una deuda que ya tiene abonos registrados.',
      );
    }

    const nextTotal =
      dto.totalAmount !== undefined
        ? new Prisma.Decimal(dto.totalAmount)
        : existing.totalAmount;

    if (nextTotal.lt(existing.paidAmount)) {
      throw new BadRequestException(
        `El monto total no puede ser menor a lo ya abonado (${toNumber(existing.paidAmount)} ${existing.currency === Currency.USD ? 'USD' : 'Bs'}).`,
      );
    }

    const nextStatus = existing.paidAmount.gte(nextTotal)
      ? DebtStatus.PAID
      : DebtStatus.OPEN;

    let nextDueDate: Date | null | undefined = undefined;
    if (dto.dueDate !== undefined) {
      nextDueDate =
        dto.dueDate === null || dto.dueDate === ''
          ? null
          : new Date(dto.dueDate);
    }

    const updated = await this.prisma.debt.update({
      where: { id },
      data: {
        ...(dto.personName !== undefined
          ? { personName: dto.personName.trim() }
          : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.totalAmount !== undefined ? { totalAmount: nextTotal } : {}),
        ...(nextDueDate !== undefined ? { dueDate: nextDueDate } : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes ? dto.notes.trim() : null }
          : {}),
        status: nextStatus,
      },
    });

    return this.formatDebt(updated, new Date(), timeZone);
  }

  async pay(userId: string, id: string, dto: PayDebtDto, timeZone?: string) {
    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const debt = await tx.debt.findFirst({ where: { id, userId } });
      if (!debt) {
        throw new NotFoundException('Registro de deuda no encontrado.');
      }
      if (debt.status === DebtStatus.PAID) {
        throw new BadRequestException('Esta deuda ya está saldada.');
      }

      const remaining = debt.totalAmount.sub(debt.paidAmount);
      if (amount.gt(remaining)) {
        throw new BadRequestException(
          `El abono supera el saldo pendiente (${toNumber(remaining)} ${debt.currency}).`,
        );
      }

      if (dto.accountId) {
        const account = await tx.account.findFirst({
          where: { id: dto.accountId, userId },
        });
        if (!account) {
          throw new NotFoundException('Cuenta no encontrada.');
        }
        if (account.isArchived) {
          throw new BadRequestException('No puedes usar una cuenta archivada.');
        }
        if (account.currency !== debt.currency) {
          throw new BadRequestException(
            `La deuda está en ${debt.currency}, pero "${account.name}" está en ${account.currency}.`,
          );
        }

        const isReceiving = debt.type === DebtType.RECEIVABLE;
        if (
          !isReceiving &&
          account.type !== AccountType.CREDIT_CARD &&
          account.currentBalance.lt(amount)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: {
            currentBalance: isReceiving
              ? { increment: amount }
              : { decrement: amount },
          },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: isReceiving
              ? TransactionType.INCOME
              : TransactionType.EXPENSE,
            scope: TransactionScope.TRANSFER,
            amount,
            currency: debt.currency,
            accountId: account.id,
            description: isReceiving
              ? `Cobro deuda: ${debt.personName}`
              : `Pago deuda: ${debt.personName}`,
            notes: dto.notes?.trim() || null,
          },
        });
      }

      const nextPaid = debt.paidAmount.add(amount);
      const updated = await tx.debt.update({
        where: { id: debt.id },
        data: {
          paidAmount: nextPaid,
          status: nextPaid.gte(debt.totalAmount)
            ? DebtStatus.PAID
            : DebtStatus.OPEN,
        },
      });

      return this.formatDebt(updated, new Date(), timeZone);
    });
  }

  async remove(userId: string, id: string) {
    const existing = await this.prisma.debt.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Registro de deuda no encontrado.');
    }
    await this.prisma.debt.delete({ where: { id } });
    return { deleted: true, id };
  }
}
