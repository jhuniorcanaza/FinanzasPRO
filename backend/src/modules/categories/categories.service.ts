import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CategoryType,
  Currency,
  Prisma,
  TransactionScope,
  TransactionType,
} from '@prisma/client';
import { getTimeZoneBoundaries } from '../../common/utils/timezone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

export type BudgetStatus = 'NONE' | 'OK' | 'WARNING' | 'EXCEEDED';

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function computeBudgetMetrics(
  monthlyBudget: number | null,
  spentThisMonth: number,
): {
  remainingBudget: number | null;
  budgetUsagePercent: number | null;
  budgetStatus: BudgetStatus;
} {
  if (monthlyBudget === null || monthlyBudget <= 0) {
    return {
      remainingBudget: null,
      budgetUsagePercent: null,
      budgetStatus: 'NONE',
    };
  }

  const remainingBudget = Number((monthlyBudget - spentThisMonth).toFixed(2));
  const budgetUsagePercent = Number(
    ((spentThisMonth / monthlyBudget) * 100).toFixed(1),
  );

  let budgetStatus: BudgetStatus = 'OK';
  if (budgetUsagePercent >= 100) {
    budgetStatus = 'EXCEEDED';
  } else if (budgetUsagePercent >= 80) {
    budgetStatus = 'WARNING';
  }

  return { remainingBudget, budgetUsagePercent, budgetStatus };
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, type?: CategoryType, timeZone?: string) {
    const tz = getTimeZoneBoundaries(timeZone);

    const [categories, monthlySpendRows] = await Promise.all([
      this.prisma.category.findMany({
        where: {
          userId,
          ...(type ? { type } : {}),
        },
        include: {
          _count: {
            select: { transactions: true },
          },
        },
        orderBy: [{ type: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.transaction.groupBy({
        by: ['categoryId', 'currency'],
        where: {
          userId,
          type: TransactionType.EXPENSE,
          scope: TransactionScope.PERSONAL,
          categoryId: { not: null },
          date: { gte: tz.startOfMonth, lte: tz.endOfMonth },
        },
        _sum: { amount: true },
      }),
    ]);

    const spendByKey = new Map<string, number>();
    for (const row of monthlySpendRows) {
      if (!row.categoryId) continue;
      spendByKey.set(`${row.categoryId}:${row.currency}`, toNumber(row._sum.amount));
    }

    return categories.map((cat) => {
      const monthlyBudget =
        cat.type === CategoryType.EXPENSE && cat.monthlyBudget !== null
          ? toNumber(cat.monthlyBudget)
          : null;
      const spentThisMonth =
        cat.type === CategoryType.EXPENSE
          ? (spendByKey.get(`${cat.id}:${cat.budgetCurrency}`) ?? 0)
          : 0;
      const metrics = computeBudgetMetrics(monthlyBudget, spentThisMonth);

      return {
        id: cat.id,
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
        color: cat.color,
        isDefault: cat.isDefault,
        monthlyBudget,
        budgetCurrency: cat.budgetCurrency,
        spentThisMonth,
        ...metrics,
        transactionCount: cat._count.transactions,
        createdAt: cat.createdAt,
      };
    });
  }

  async getBudgetsSummary(
    userId: string,
    currency?: Currency,
    timeZone?: string,
  ) {
    const allExpenses = await this.findAll(userId, CategoryType.EXPENSE, timeZone);
    const budgeted = allExpenses
      .filter(
        (c) =>
          c.monthlyBudget !== null &&
          (!currency || c.budgetCurrency === currency),
      )
      .sort((a, b) => (b.budgetUsagePercent ?? 0) - (a.budgetUsagePercent ?? 0));

    const totalBudgeted = Number(
      budgeted.reduce((sum, c) => sum + (c.monthlyBudget ?? 0), 0).toFixed(2),
    );
    const totalSpent = Number(
      budgeted.reduce((sum, c) => sum + c.spentThisMonth, 0).toFixed(2),
    );
    const overallPercent =
      totalBudgeted > 0
        ? Number(((totalSpent / totalBudgeted) * 100).toFixed(1))
        : 0;

    return {
      currency: currency ?? Currency.BOB,
      summary: {
        count: budgeted.length,
        warningCount: budgeted.filter((c) => c.budgetStatus === 'WARNING').length,
        exceededCount: budgeted.filter((c) => c.budgetStatus === 'EXCEEDED').length,
        totalBudgeted,
        totalSpent,
        remainingTotal: Number((totalBudgeted - totalSpent).toFixed(2)),
        overallPercent,
      },
      items: budgeted,
    };
  }

  async create(userId: string, dto: CreateCategoryDto) {
    const cleanName = dto.name.trim();

    const duplicate = await this.prisma.category.findFirst({
      where: {
        userId,
        type: dto.type,
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `Ya tienes una categoría llamada "${duplicate.name}" para este tipo.`,
      );
    }

    const monthlyBudget =
      dto.type === CategoryType.EXPENSE &&
      dto.monthlyBudget !== undefined &&
      dto.monthlyBudget !== null
        ? new Prisma.Decimal(dto.monthlyBudget)
        : null;

    const created = await this.prisma.category.create({
      data: {
        userId,
        name: cleanName,
        type: dto.type,
        color:
          dto.color ??
          (dto.type === CategoryType.INCOME ? '#10b981' : '#f59e0b'),
        icon: dto.icon ?? 'tag',
        monthlyBudget,
        budgetCurrency: dto.budgetCurrency ?? Currency.BOB,
        isDefault: false,
      },
    });

    const budgetNum =
      created.monthlyBudget !== null ? toNumber(created.monthlyBudget) : null;

    return {
      id: created.id,
      name: created.name,
      type: created.type,
      icon: created.icon,
      color: created.color,
      isDefault: created.isDefault,
      monthlyBudget: budgetNum,
      budgetCurrency: created.budgetCurrency,
      spentThisMonth: 0,
      ...computeBudgetMetrics(budgetNum, 0),
      transactionCount: 0,
      createdAt: created.createdAt,
    };
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCategoryDto,
    timeZone?: string,
  ) {
    const category = await this.prisma.category.findFirst({
      where: { id, userId },
    });

    if (!category) {
      throw new NotFoundException('Categoría no encontrada.');
    }

    const cleanName = dto.name?.trim();
    if (cleanName && cleanName.toLowerCase() !== category.name.toLowerCase()) {
      const duplicate = await this.prisma.category.findFirst({
        where: {
          userId,
          type: category.type,
          id: { not: id },
          name: { equals: cleanName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Ya existe otra categoría llamada "${duplicate.name}".`,
        );
      }
    }

    const budgetUpdate: Prisma.CategoryUpdateInput = {};
    if (dto.monthlyBudget !== undefined) {
      budgetUpdate.monthlyBudget =
        category.type === CategoryType.EXPENSE && dto.monthlyBudget !== null
          ? new Prisma.Decimal(dto.monthlyBudget)
          : null;
    }
    if (dto.budgetCurrency !== undefined) {
      budgetUpdate.budgetCurrency = dto.budgetCurrency;
    }

    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(cleanName ? { name: cleanName } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
        ...budgetUpdate,
      },
      include: {
        _count: { select: { transactions: true } },
      },
    });

    const tz = getTimeZoneBoundaries(timeZone);
    let spentThisMonth = 0;
    if (updated.type === CategoryType.EXPENSE) {
      const agg = await this.prisma.transaction.aggregate({
        where: {
          userId,
          categoryId: updated.id,
          type: TransactionType.EXPENSE,
          scope: TransactionScope.PERSONAL,
          currency: updated.budgetCurrency,
          date: { gte: tz.startOfMonth, lte: tz.endOfMonth },
        },
        _sum: { amount: true },
      });
      spentThisMonth = toNumber(agg._sum.amount);
    }

    const budgetNum =
      updated.type === CategoryType.EXPENSE && updated.monthlyBudget !== null
        ? toNumber(updated.monthlyBudget)
        : null;

    return {
      id: updated.id,
      name: updated.name,
      type: updated.type,
      icon: updated.icon,
      color: updated.color,
      isDefault: updated.isDefault,
      monthlyBudget: budgetNum,
      budgetCurrency: updated.budgetCurrency,
      spentThisMonth,
      ...computeBudgetMetrics(budgetNum, spentThisMonth),
      transactionCount: updated._count.transactions,
      createdAt: updated.createdAt,
    };
  }

  async remove(userId: string, id: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, userId },
    });

    if (!category) {
      throw new NotFoundException('Categoría no encontrada.');
    }

    await this.prisma.category.delete({ where: { id } });
    return { deleted: true, id };
  }
}
