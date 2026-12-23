import { Injectable } from '@nestjs/common';
import { CategoryType, Currency, Prisma } from '@prisma/client';
import { invalidateAuthCacheForUser } from '../../common/guards/supabase-auth.guard';
import { sanitizeTimeZone } from '../../common/utils/timezone.util';
import { PrismaService } from '../../prisma/prisma.service';

const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}> = [
  { name: 'Pasajes', type: CategoryType.EXPENSE, icon: 'bus', color: '#f59e0b' },
  { name: 'Comida', type: CategoryType.EXPENSE, icon: 'utensils', color: '#ef4444' },
  { name: 'Servicios', type: CategoryType.EXPENSE, icon: 'zap', color: '#3b82f6' },
  { name: 'Salud', type: CategoryType.EXPENSE, icon: 'heart', color: '#ec4899' },
  { name: 'Gustos y Ocio', type: CategoryType.EXPENSE, icon: 'sparkles', color: '#8b5cf6' },
  { name: 'Casa', type: CategoryType.EXPENSE, icon: 'home', color: '#f97316' },
  { name: 'Educación', type: CategoryType.EXPENSE, icon: 'graduation-cap', color: '#0ea5e9' },
  { name: 'Otros Gastos', type: CategoryType.EXPENSE, icon: 'tag', color: '#64748b' },
  { name: 'Sueldo / Trabajo', type: CategoryType.INCOME, icon: 'briefcase', color: '#10b981' },
  { name: 'Ingresos Extra', type: CategoryType.INCOME, icon: 'plus-circle', color: '#14b8a6' },
];

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const profileWithCount = await this.prisma.userProfile.findUniqueOrThrow({
      where: { id: userId },
      include: {
        _count: {
          select: {
            categories: true,
            accounts: { where: { isArchived: false } },
          },
        },
      },
    });

    if (profileWithCount._count.categories === 0) {
      await this.prisma.category.createMany({
        data: DEFAULT_CATEGORIES.map((category) => ({
          ...category,
          userId,
          isDefault: true,
        })),
        skipDuplicates: true,
      });
    }

    const { _count, ...profile } = profileWithCount;
    return {
      ...profile,
      protectedReserve: Number(Number(profile.protectedReserve ?? 0).toFixed(2)),
      accountsCount: _count.accounts,
    };
  }

  async updatePreferences(
    userId: string,
    data: {
      fullName?: string;
      nickname?: string | null;
      avatarUrl?: string | null;
      defaultCurrency?: Currency;
      resaleModuleEnabled?: boolean;
      timezone?: string;
      protectedReserve?: number;
    },
  ) {
    const cleanFullName =
      data.fullName !== undefined ? data.fullName.trim() : undefined;
    const cleanNickname =
      data.nickname !== undefined
        ? data.nickname
          ? data.nickname.trim()
          : null
        : undefined;
    const cleanAvatar =
      data.avatarUrl !== undefined
        ? data.avatarUrl
          ? data.avatarUrl.trim()
          : null
        : undefined;

    const updated = await this.prisma.userProfile.update({
      where: { id: userId },
      data: {
        ...(cleanFullName ? { fullName: cleanFullName } : {}),
        ...(cleanNickname !== undefined ? { nickname: cleanNickname } : {}),
        ...(cleanAvatar !== undefined ? { avatarUrl: cleanAvatar } : {}),
        ...(data.defaultCurrency !== undefined
          ? { defaultCurrency: data.defaultCurrency }
          : {}),
        ...(data.resaleModuleEnabled !== undefined
          ? { resaleModuleEnabled: data.resaleModuleEnabled }
          : {}),
        ...(data.timezone !== undefined
          ? { timezone: sanitizeTimeZone(data.timezone) }
          : {}),
        ...(data.protectedReserve !== undefined
          ? {
              protectedReserve: new Prisma.Decimal(
                Math.max(0, Number(data.protectedReserve.toFixed(2))),
              ),
            }
          : {}),
      },
      include: {
        _count: {
          select: { accounts: { where: { isArchived: false } } },
        },
      },
    });
    invalidateAuthCacheForUser(userId);
    const { _count, ...profile } = updated;
    return {
      ...profile,
      protectedReserve: Number(Number(profile.protectedReserve ?? 0).toFixed(2)),
      accountsCount: _count.accounts,
    };
  }
}
