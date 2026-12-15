import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Currency, GoalStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsHexColor,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateGoalDto {
  @ApiProperty({ example: 'Celular gama alta' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del objetivo es obligatorio.' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(80, { message: 'El nombre no puede superar los 80 caracteres.' })
  name: string;

  @ApiProperty({ example: 5000 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto objetivo debe ser válido (máximo 2 decimales).' },
  )
  @Min(1, { message: 'El monto objetivo debe ser mayor o igual a 1.' })
  targetAmount: number;

  @ApiPropertyOptional({ example: 500, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El ahorro inicial debe ser válido.' },
  )
  @Min(0, { message: 'El ahorro inicial no puede ser negativo.' })
  currentAmount?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Si true y currentAmount > 0, aparta ese dinero descontándolo de accountId.',
  })
  @IsOptional()
  @IsBoolean()
  deductFromAccount?: boolean;

  @ApiPropertyOptional({
    description:
      'Cuenta desde donde se aparta el ahorro inicial cuando deductFromAccount es true.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Selecciona una cuenta válida.' })
  accountId?: string;

  @ApiPropertyOptional({ enum: Currency, default: Currency.BOB })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiProperty({ example: '2027-06-01T00:00:00.000Z' })
  @IsDateString({}, { message: 'Selecciona una fecha objetivo válida.' })
  targetDate: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  priority?: number;

  @ApiPropertyOptional({ example: 'smartphone' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  icon?: string;

  @ApiPropertyOptional({ example: '#3b82f6' })
  @IsOptional()
  @IsHexColor()
  color?: string;
}

export class UpdateGoalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  targetAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  targetDate?: string;

  @ApiPropertyOptional({ enum: GoalStatus })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsHexColor()
  color?: string;
}
