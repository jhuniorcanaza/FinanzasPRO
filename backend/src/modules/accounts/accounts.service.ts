import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountType,
  Currency,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdjustBalanceDto } from './dto/adjust-balance.dto';
import { CreateAccountDto } from './dto/create-account.dto';
import { TransferDto } from './dto/transfer.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, includeArchived = false) {
    const accounts = await this.prisma.account.findMany({
      where: {
        userId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      include: {
        _count: {
          select: {
            transactions: true,
            destinationTransactions: true,
          },
        },
      },
      orderBy: [{ isArchived: 'asc' }, { createdAt: 'asc' }],
    });

    const totalsByCurrency: Record<Currency, number> = { BOB: 0, USD: 0 };
    const businessCapitalByCurrency: Record<Currency, number> = {
      BOB: 0,
      USD: 0,
    };
    const personalLiquidityByCurrency: Record<Currency, number> = {
      BOB: 0,
      USD: 0,
    };

    let activeCount = 0;
    let archivedCount = 0;

    const formatted = accounts.map((acc) => {
      const balance = toNumber(acc.currentBalance);
      const initialBalance = toNumber(acc.initialBalance);
      const transactionCount =
        acc._count.transactions + acc._count.destinationTransactions;

      if (acc.isArchived) {
        archivedCount += 1;
      } else {
        activeCount += 1;
        totalsByCurrency[acc.currency] = Number(
          (totalsByCurrency[acc.currency] + balance).toFixed(2),
        );
        if (acc.isBusinessCapital) {
          businessCapitalByCurrency[acc.currency] = Number(
            (businessCapitalByCurrency[acc.currency] + balance).toFixed(2),
          );
        } else {
          personalLiquidityByCurrency[acc.currency] = Number(
            (personalLiquidityByCurrency[acc.currency] + balance).toFixed(2),
          );
        }
      }

      return {
        id: acc.id,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        initialBalance,
        currentBalance: balance,
        isBusinessCapital: acc.isBusinessCapital,
        color: acc.color,
        icon: acc.icon,
        isArchived: acc.isArchived,
        transactionCount,
        createdAt: acc.createdAt,
        updatedAt: acc.updatedAt,
      };
    });

    return {
      accounts: formatted,
      summary: {
        activeCount,
        archivedCount,
        totalsByCurrency,
        personalLiquidityByCurrency,
        businessCapitalByCurrency,
      },
    };
  }

  async findOne(userId: string, id: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
      include: {
        _count: {
          select: {
            transactions: true,
            destinationTransactions: true,
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    const recentTransactions = await this.prisma.transaction.findMany({
      where: {
        userId,
        OR: [{ accountId: id }, { destinationAccountId: id }],
      },
      include: {
        account: { select: { id: true, name: true, currency: true, color: true } },
        destinationAccount: {
          select: { id: true, name: true, currency: true, color: true },
        },
        category: { select: { id: true, name: true, color: true, icon: true } },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 25,
    });

    return {
      account: {
        id: account.id,
        name: account.name,
        type: account.type,
        currency: account.currency,
        initialBalance: toNumber(account.initialBalance),
        currentBalance: toNumber(account.currentBalance),
        isBusinessCapital: account.isBusinessCapital,
        color: account.color,
        icon: account.icon,
        isArchived: account.isArchived,
        transactionCount:
          account._count.transactions + account._count.destinationTransactions,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      },
      recentTransactions: recentTransactions.map((tx) => ({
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
        account: tx.account,
        destinationAccount: tx.destinationAccount,
        category: tx.category,
        direction:
          tx.type === TransactionType.TRANSFER
            ? tx.destinationAccountId === id
              ? 'IN'
              : 'OUT'
            : tx.type === TransactionType.INCOME ||
                tx.type === TransactionType.RESALE_SALE
              ? 'IN'
              : 'OUT',
      })),
    };
  }

  async create(userId: string, dto: CreateAccountDto) {
    const cleanName = dto.name.trim();
    const currency = dto.currency ?? Currency.BOB;
    const initial = new Prisma.Decimal(dto.initialBalance ?? 0);

    const existing = await this.prisma.account.findFirst({
      where: {
        userId,
        currency,
        isArchived: false,
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });

    if (existing) {
      throw new ConflictException(
        `Ya tienes una cuenta activa llamada "${existing.name}" en ${currency}.`,
      );
    }

    const created = await this.prisma.account.create({
      data: {
        userId,
        name: cleanName,
        type: dto.type,
        currency,
        initialBalance: initial,
        currentBalance: initial,
        isBusinessCapital: dto.isBusinessCapital ?? false,
        color: dto.color ?? this.getDefaultColor(dto.type),
        icon: dto.icon ?? this.getDefaultIcon(dto.type),
      },
    });

    return {
      ...created,
      initialBalance: toNumber(created.initialBalance),
      currentBalance: toNumber(created.currentBalance),
      transactionCount: 0,
    };
  }

  async update(userId: string, id: string, dto: UpdateAccountDto) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    });

    if (!account) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    const cleanName = dto.name?.trim();
    if (cleanName && cleanName.toLowerCase() !== account.name.toLowerCase()) {
      const duplicate = await this.prisma.account.findFirst({
        where: {
          userId,
          currency: account.currency,
          isArchived: false,
          id: { not: id },
          name: { equals: cleanName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Ya existe otra cuenta activa llamada "${duplicate.name}" en ${account.currency}.`,
        );
      }
    }

    const updated = await this.prisma.account.update({
      where: { id },
      data: {
        ...(cleanName ? { name: cleanName } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.isBusinessCapital !== undefined
          ? { isBusinessCapital: dto.isBusinessCapital }
          : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
      },
    });

    return {
      ...updated,
      initialBalance: toNumber(updated.initialBalance),
      currentBalance: toNumber(updated.currentBalance),
    };
  }

  async adjustBalance(userId: string, id: string, dto: AdjustBalanceDto) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.account.findFirst({
        where: { id, userId },
      });

      if (!account) {
        throw new NotFoundException('Cuenta no encontrada.');
      }

      if (account.isArchived) {
        throw new BadRequestException(
          'No puedes ajustar el saldo de una cuenta archivada. Restáurala primero.',
        );
      }

      const targetBalance = new Prisma.Decimal(dto.newBalance);
      const diff = targetBalance.sub(account.currentBalance);

      if (diff.eq(0)) {
        return {
          account: {
            ...account,
            initialBalance: toNumber(account.initialBalance),
            currentBalance: toNumber(account.currentBalance),
          },
          adjustment: null,
        };
      }

      const isIncrease = diff.gt(0);
      const absAmount = diff.abs();

      const updatedAccount = await tx.account.update({
        where: { id },
        data: { currentBalance: targetBalance },
      });

      const fmtMoney = (n: number, cur: Currency) => {
        const formatted = new Intl.NumberFormat('es-BO', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(n);
        return cur === Currency.USD ? `$ ${formatted} USD` : `${formatted} Bs`;
      };

      const adjustmentTx = await tx.transaction.create({
        data: {
          userId,
          type: isIncrease ? TransactionType.INCOME : TransactionType.EXPENSE,
          scope: TransactionScope.ADJUSTMENT,
          amount: absAmount,
          currency: account.currency,
          accountId: account.id,
          description:
            dto.reason?.trim() ||
            `Ajuste manual de saldo (${isIncrease ? '+' : '-'}${fmtMoney(toNumber(absAmount), account.currency)})`,
          notes: `Saldo anterior: ${fmtMoney(toNumber(account.currentBalance), account.currency)} → Nuevo saldo: ${fmtMoney(toNumber(targetBalance), account.currency)}`,
        },
      });

      return {
        account: {
          ...updatedAccount,
          initialBalance: toNumber(updatedAccount.initialBalance),
          currentBalance: toNumber(updatedAccount.currentBalance),
        },
        adjustment: {
          id: adjustmentTx.id,
          type: adjustmentTx.type,
          amount: toNumber(adjustmentTx.amount),
          description: adjustmentTx.description,
        },
      };
    });
  }

  async setArchived(userId: string, id: string, isArchived: boolean) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    });

    if (!account) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    if (!isArchived) {
      const duplicate = await this.prisma.account.findFirst({
        where: {
          userId,
          currency: account.currency,
          isArchived: false,
          id: { not: id },
          name: { equals: account.name, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Ya tienes una cuenta activa llamada "${duplicate.name}" en ${account.currency}.`,
        );
      }
    }

    const updated = await this.prisma.account.update({
      where: { id },
      data: { isArchived },
    });

    return {
      ...updated,
      initialBalance: toNumber(updated.initialBalance),
      currentBalance: toNumber(updated.currentBalance),
    };
  }

  async remove(userId: string, id: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
      include: {
        _count: {
          select: {
            transactions: true,
            destinationTransactions: true,
            recurringExpenses: true,
            resaleSales: true,
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    const totalLinks =
      account._count.transactions +
      account._count.destinationTransactions +
      account._count.recurringExpenses +
      account._count.resaleSales;

    if (totalLinks > 0) {
      throw new BadRequestException(
        'Esta cuenta ya tiene movimientos asociados. Archívala en lugar de eliminarla para mantener tu historial financiero intacto.',
      );
    }

    await this.prisma.account.delete({ where: { id } });
    return { deleted: true, id };
  }

  async transfer(userId: string, dto: TransferDto) {
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException(
        'La cuenta de origen y la cuenta de destino deben ser diferentes.',
      );
    }

    const amount = new Prisma.Decimal(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      const [fromAccount, toAccount] = await Promise.all([
        tx.account.findFirst({
          where: { id: dto.fromAccountId, userId },
        }),
        tx.account.findFirst({
          where: { id: dto.toAccountId, userId },
        }),
      ]);

      if (!fromAccount) {
        throw new NotFoundException('La cuenta de origen no existe.');
      }
      if (!toAccount) {
        throw new NotFoundException('La cuenta de destino no existe.');
      }
      if (fromAccount.isArchived || toAccount.isArchived) {
        throw new BadRequestException(
          'No puedes realizar traspasos con cuentas archivadas.',
        );
      }

      const isCrossCurrency = fromAccount.currency !== toAccount.currency;
      if (isCrossCurrency && !dto.destinationAmount) {
        throw new BadRequestException(
          `Estás transfiriendo de ${fromAccount.currency} a ${toAccount.currency}. Indica el monto exacto que llega a la cuenta destino.`,
        );
      }

      const creditedAmount = isCrossCurrency
        ? new Prisma.Decimal(dto.destinationAmount!)
        : amount;

      if (
        fromAccount.type !== AccountType.CREDIT_CARD &&
        fromAccount.currentBalance.lt(amount)
      ) {
        throw new BadRequestException(
          `Saldo insuficiente en "${fromAccount.name}". Disponible: ${toNumber(fromAccount.currentBalance)} ${fromAccount.currency}.`,
        );
      }

      const updatedFrom = await tx.account.update({
        where: { id: fromAccount.id },
        data: {
          currentBalance: { decrement: amount },
        },
      });

      const updatedTo = await tx.account.update({
        where: { id: toAccount.id },
        data: {
          currentBalance: { increment: creditedAmount },
        },
      });

      const defaultDesc = `Traspaso: ${fromAccount.name} → ${toAccount.name}`;
      const exchangeNote = isCrossCurrency
        ? `Cambio de divisa: ${toNumber(amount)} ${fromAccount.currency} → ${toNumber(creditedAmount)} ${toAccount.currency}`
        : null;

      const combinedNotes = [exchangeNote, dto.notes?.trim()]
        .filter(Boolean)
        .join(' · ');

      const transferTx = await tx.transaction.create({
        data: {
          userId,
          type: TransactionType.TRANSFER,
          scope: TransactionScope.TRANSFER,
          amount,
          destinationAmount: isCrossCurrency ? creditedAmount : null,
          currency: fromAccount.currency,
          accountId: fromAccount.id,
          destinationAccountId: toAccount.id,
          description: dto.description?.trim() || defaultDesc,
          notes: combinedNotes || null,
          date: dto.date ? new Date(dto.date) : new Date(),
        },
        include: {
          account: { select: { id: true, name: true, currency: true, color: true } },
          destinationAccount: {
            select: { id: true, name: true, currency: true, color: true },
          },
        },
      });

      return {
        transfer: {
          id: transferTx.id,
          amount: toNumber(transferTx.amount),
          destinationAmount:
            transferTx.destinationAmount !== null
              ? toNumber(transferTx.destinationAmount)
              : toNumber(transferTx.amount),
          currency: transferTx.currency,
          destinationCurrency: toAccount.currency,
          description: transferTx.description,
          notes: transferTx.notes,
          date: transferTx.date,
          fromAccount: transferTx.account,
          toAccount: transferTx.destinationAccount,
        },
        balances: {
          fromAccount: {
            id: updatedFrom.id,
            name: updatedFrom.name,
            currentBalance: toNumber(updatedFrom.currentBalance),
            currency: updatedFrom.currency,
          },
          toAccount: {
            id: updatedTo.id,
            name: updatedTo.name,
            currentBalance: toNumber(updatedTo.currentBalance),
            currency: updatedTo.currency,
          },
        },
      };
    });
  }

  async getRecentTransfers(userId: string, limit = 20) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const transfers = await this.prisma.transaction.findMany({
      where: {
        userId,
        type: TransactionType.TRANSFER,
      },
      include: {
        account: {
          select: { id: true, name: true, currency: true, color: true, type: true },
        },
        destinationAccount: {
          select: { id: true, name: true, currency: true, color: true, type: true },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: safeLimit,
    });

    return transfers.map((t) => ({
      id: t.id,
      amount: toNumber(t.amount),
      destinationAmount:
        t.destinationAmount !== null
          ? toNumber(t.destinationAmount)
          : toNumber(t.amount),
      currency: t.currency,
      destinationCurrency: t.destinationAccount?.currency ?? t.currency,
      description: t.description,
      notes: t.notes,
      date: t.date,
      fromAccount: t.account,
      toAccount: t.destinationAccount,
    }));
  }

  async revertTransfer(userId: string, transferId: string) {
    return this.prisma.$transaction(async (tx) => {
      const transferTx = await tx.transaction.findFirst({
        where: {
          id: transferId,
          userId,
          type: TransactionType.TRANSFER,
        },
      });

      if (!transferTx || !transferTx.destinationAccountId) {
        throw new NotFoundException('Traspaso no encontrado.');
      }

      const creditedAmount = transferTx.destinationAmount ?? transferTx.amount;

      const toAccount = await tx.account.findFirst({
        where: { id: transferTx.destinationAccountId, userId },
      });

      if (!toAccount) {
        throw new NotFoundException('Cuenta destino no encontrada.');
      }

      if (
        toAccount.type !== AccountType.CREDIT_CARD &&
        toAccount.currentBalance.lt(creditedAmount)
      ) {
        throw new BadRequestException(
          `No se puede revertir porque "${toAccount.name}" no tiene suficiente saldo disponible (${toNumber(toAccount.currentBalance)} ${toAccount.currency}).`,
        );
      }

      await tx.account.update({
        where: { id: transferTx.accountId },
        data: { currentBalance: { increment: transferTx.amount } },
      });

      await tx.account.update({
        where: { id: transferTx.destinationAccountId },
        data: { currentBalance: { decrement: creditedAmount } },
      });

      await tx.transaction.delete({
        where: { id: transferTx.id },
      });

      return { reverted: true, id: transferTx.id };
    });
  }

  private getDefaultColor(type: AccountType): string {
    switch (type) {
      case AccountType.BANK:
        return '#0ea5e9';
      case AccountType.CASH:
        return '#10b981';
      case AccountType.WALLET:
        return '#8b5cf6';
      case AccountType.CREDIT_CARD:
        return '#f59e0b';
      case AccountType.SAVINGS:
        return '#14b8a6';
      default:
        return '#10b981';
    }
  }

  private getDefaultIcon(type: AccountType): string {
    switch (type) {
      case AccountType.BANK:
        return 'landmark';
      case AccountType.CASH:
        return 'banknote';
      case AccountType.WALLET:
        return 'smartphone';
      case AccountType.CREDIT_CARD:
        return 'credit-card';
      case AccountType.SAVINGS:
        return 'piggy-bank';
      default:
        return 'wallet';
    }
  }
}
