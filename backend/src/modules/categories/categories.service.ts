import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CategoryType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string, type?: CategoryType) {
    const categories = await this.prisma.category.findMany({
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
    });

    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      type: cat.type,
      icon: cat.icon,
      color: cat.color,
      isDefault: cat.isDefault,
      transactionCount: cat._count.transactions,
      createdAt: cat.createdAt,
    }));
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

    const created = await this.prisma.category.create({
      data: {
        userId,
        name: cleanName,
        type: dto.type,
        color:
          dto.color ??
          (dto.type === CategoryType.INCOME ? '#10b981' : '#f59e0b'),
        icon: dto.icon ?? 'tag',
        isDefault: false,
      },
    });

    return {
      ...created,
      transactionCount: 0,
    };
  }

  async update(userId: string, id: string, dto: UpdateCategoryDto) {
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

    return this.prisma.category.update({
      where: { id },
      data: {
        ...(cleanName ? { name: cleanName } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
      },
    });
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
