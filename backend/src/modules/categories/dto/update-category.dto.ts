import { ApiPropertyOptional } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsHexColor,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Transporte y Pasajes' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(40, { message: 'El nombre no puede superar los 40 caracteres.' })
  name?: string;

  @ApiPropertyOptional({ example: '#f59e0b' })
  @IsOptional()
  @IsHexColor({ message: 'El color debe ser hexadecimal válido.' })
  color?: string;

  @ApiPropertyOptional({ example: 'bus' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  icon?: string;

  @ApiPropertyOptional({
    example: 250,
    nullable: true,
    description: 'Tope máximo mensual (null para desactivar presupuesto)',
  })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El presupuesto mensual debe ser un número válido (máx. 2 decimales).' },
  )
  @Min(0.01, { message: 'El presupuesto mensual debe ser mayor a 0.' })
  monthlyBudget?: number | null;

  @ApiPropertyOptional({ enum: Currency, example: Currency.BOB })
  @IsOptional()
  @IsEnum(Currency, { message: 'Moneda de presupuesto inválida.' })
  budgetCurrency?: Currency;
}
