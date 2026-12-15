import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  Currency,
  DebtStatus,
  DebtType,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateDebtDto, PayDebtDto } from './dto/debt.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

@Injectable()
export class DebtsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    userId: string,
    query: { status?: 'ALL' | DebtStatus; currency?: Currency },
  ) {
    const currency = query.currency ?? Currency.BOB;
    const all = await this.prisma.debt.findMany({
      where: { userId, currency },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
    });

    let totalReceivableOpen = 0;
    let totalPayableOpen = 0;

    const formattedAll = all.map((d) => {
      const total = toNumber(d.totalAmount);
      const paid = toNumber(d.paidAmount);
      const remaining = Number(Math.max(0, total - paid).toFixed(2));
      const progressPercent =
        total > 0 ? Math.min(100, Number(((paid / total) * 100).toFixed(1))) : 0;

      if (d.status === DebtStatus.OPEN) {
        if (d.type === DebtType.RECEIVABLE) totalReceivableOpen += remaining;
        else totalPayableOpen += remaining;
      }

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
        status: d.status,
        notes: d.notes,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      };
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
      },
    };
  }

  async create(userId: string, dto: CreateDebtDto) {
    const total = new Prisma.Decimal(dto.totalAmount);
    const paid = new Prisma.Decimal(dto.paidAmount ?? 0);
    const currency = dto.currency ?? Currency.BOB;
    if (paid.gt(total)) {
      throw new BadRequestException(
        'El monto ya pagado no puede superar el total de la deuda.',
      );
    }

    const shouldAffectAccount = Boolean(dto.affectAccount);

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
          account.currentBalance.lt(total)
        ) {
          throw new BadRequestException(
            `Saldo insuficiente en "${account.name}". Disponible: ${toNumber(account.currentBalance)} ${account.currency}.`,
          );
        }

        await tx.account.update({
          where: { id: account.id },
          data: {
            currentBalance: isLending
              ? { decrement: total }
              : { increment: total },
          },
        });

        await tx.transaction.create({
          data: {
            userId,
            type: isLending ? TransactionType.EXPENSE : TransactionType.INCOME,
            scope: TransactionScope.TRANSFER,
            amount: total,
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

    return {
      ...created,
      totalAmount: toNumber(created.totalAmount),
      paidAmount: toNumber(created.paidAmount),
    };
  }

  async pay(userId: string, id: string, dto: PayDebtDto) {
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

      return {
        ...updated,
        totalAmount: toNumber(updated.totalAmount),
        paidAmount: toNumber(updated.paidAmount),
      };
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
