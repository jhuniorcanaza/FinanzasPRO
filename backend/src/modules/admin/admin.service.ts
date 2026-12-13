import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SubscriptionPlan, UserRole } from '@prisma/client';
import { invalidateAuthCacheForUser } from '../../common/guards/supabase-auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateUserAdminDto } from './dto/update-user-admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeUsers,
      proUsers,
      adminUsers,
      newUsersLast7Days,
      newUsersLast30Days,
      inventoryModuleEnabledCount,
      totalAccountsCreated,
      totalTransactionsCreated,
      totalInventoryItemsCreated,
      totalGoalsCreated,
    ] = await Promise.all([
      this.prisma.userProfile.count(),
      this.prisma.userProfile.count({ where: { isActive: true } }),
      this.prisma.userProfile.count({ where: { plan: SubscriptionPlan.PRO } }),
      this.prisma.userProfile.count({ where: { role: UserRole.ADMIN } }),
      this.prisma.userProfile.count({
        where: { createdAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.userProfile.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.userProfile.count({ where: { resaleModuleEnabled: true } }),
      this.prisma.account.count(),
      this.prisma.transaction.count(),
      this.prisma.resaleItem.count(),
      this.prisma.goal.count(),
    ]);

    const suspendedUsers = totalUsers - activeUsers;
    const freeUsers = totalUsers - proUsers;
    const conversionRatePercent =
      totalUsers > 0 ? Number(((proUsers / totalUsers) * 100).toFixed(1)) : 0;

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
        pro: proUsers,
        free: freeUsers,
        admins: adminUsers,
        newLast7Days: newUsersLast7Days,
        newLast30Days: newUsersLast30Days,
        conversionRatePercent,
        inventoryModuleEnabledCount,
      },
      platformUsage: {
        accounts: totalAccountsCreated,
        transactions: totalTransactionsCreated,
        inventoryItems: totalInventoryItemsCreated,
        goals: totalGoalsCreated,
      },
    };
  }

  async listUsers(query: {
    search?: string;
    plan?: 'ALL' | SubscriptionPlan;
    status?: 'ALL' | 'ACTIVE' | 'SUSPENDED';
    role?: 'ALL' | UserRole;
  }) {
    const where: Prisma.UserProfileWhereInput = {
      ...(query.plan && query.plan !== 'ALL' ? { plan: query.plan } : {}),
      ...(query.role && query.role !== 'ALL' ? { role: query.role } : {}),
      ...(query.status === 'ACTIVE'
        ? { isActive: true }
        : query.status === 'SUSPENDED'
          ? { isActive: false }
          : {}),
      ...(query.search?.trim()
        ? {
            OR: [
              {
                email: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                fullName: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                nickname: {
                  contains: query.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const users = await this.prisma.userProfile.findMany({
      where,
      include: {
        _count: {
          select: {
            accounts: true,
            transactions: true,
            resaleItems: true,
            goals: true,
          },
        },
      },
      orderBy: [{ role: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      nickname: u.nickname,
      avatarUrl: u.avatarUrl,
      role: u.role,
      plan: u.plan,
      defaultCurrency: u.defaultCurrency,
      resaleModuleEnabled: u.resaleModuleEnabled,
      isActive: u.isActive,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      stats: {
        accounts: u._count.accounts,
        transactions: u._count.transactions,
        inventoryItems: u._count.resaleItems,
        goals: u._count.goals,
      },
    }));
  }

  async updateUser(
    adminId: string,
    targetUserId: string,
    dto: UpdateUserAdminDto,
  ) {
    const target = await this.prisma.userProfile.findUnique({
      where: { id: targetUserId },
    });

    if (!target) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    if (targetUserId === adminId && dto.isActive === false) {
      throw new BadRequestException(
        'No puedes suspender tu propia cuenta de administrador.',
      );
    }

    if (
      target.role === UserRole.ADMIN &&
      (dto.role === UserRole.USER || dto.isActive === false)
    ) {
      const otherActiveAdmins = await this.prisma.userProfile.count({
        where: {
          role: UserRole.ADMIN,
          isActive: true,
          id: { not: targetUserId },
        },
      });
      if (otherActiveAdmins === 0) {
        throw new BadRequestException(
          'Debe quedar al menos un administrador activo en la plataforma.',
        );
      }
    }

    const updated = await this.prisma.userProfile.update({
      where: { id: targetUserId },
      data: {
        ...(dto.plan !== undefined ? { plan: dto.plan } : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.resaleModuleEnabled !== undefined
          ? { resaleModuleEnabled: dto.resaleModuleEnabled }
          : {}),
      },
      include: {
        _count: {
          select: {
            accounts: true,
            transactions: true,
            resaleItems: true,
            goals: true,
          },
        },
      },
    });

    // Invalida el caché de auth al instante para que suspensión/plan/rol aplique de inmediato
    invalidateAuthCacheForUser(targetUserId);

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      role: updated.role,
      plan: updated.plan,
      defaultCurrency: updated.defaultCurrency,
      resaleModuleEnabled: updated.resaleModuleEnabled,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      stats: {
        accounts: updated._count.accounts,
        transactions: updated._count.transactions,
        inventoryItems: updated._count.resaleItems,
        goals: updated._count.goals,
      },
    };
  }
}
