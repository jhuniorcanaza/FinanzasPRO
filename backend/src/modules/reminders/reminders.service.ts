import { Injectable, NotFoundException } from '@nestjs/common';
import { ReminderRepeat } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateReminderDto, UpdateReminderDto } from './dto/reminder.dto';

function advanceReminderDate(current: Date, repeat: ReminderRepeat, now: Date): Date {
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

@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string) {
    const now = new Date();
    const items = await this.prisma.reminder.findMany({
      where: { userId },
      orderBy: [{ isEnabled: 'desc' }, { remindAt: 'asc' }],
    });

    const formatted = items.map((r) => ({
      ...r,
      isDue: r.isEnabled && r.remindAt <= now,
    }));

    return {
      items: formatted,
      dueCount: formatted.filter((r) => r.isDue).length,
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
