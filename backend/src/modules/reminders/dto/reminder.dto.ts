import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReminderRepeat } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateReminderDto {
  @ApiProperty({ example: 'Anotar mis gastos del día' })
  @IsString()
  @IsNotEmpty({ message: 'El título del recordatorio es obligatorio.' })
  @MinLength(2)
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional({ example: 'Revisar pasajes y compras en efectivo' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiProperty({ example: '2026-12-14T00:00:00.000Z' })
  @IsDateString({}, { message: 'Fecha y hora del recordatorio inválidas.' })
  remindAt: string;

  @ApiPropertyOptional({ enum: ReminderRepeat, default: ReminderRepeat.ONCE })
  @IsOptional()
  @IsEnum(ReminderRepeat)
  repeat?: ReminderRepeat;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class UpdateReminderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  remindAt?: string;

  @ApiPropertyOptional({ enum: ReminderRepeat })
  @IsOptional()
  @IsEnum(ReminderRepeat)
  repeat?: ReminderRepeat;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
