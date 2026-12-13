import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType, Currency } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateAccountDto {
  @ApiProperty({ example: 'BCP Bolivia' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la cuenta es obligatorio.' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(60, { message: 'El nombre no puede superar los 60 caracteres.' })
  name: string;

  @ApiProperty({ enum: AccountType, default: AccountType.BANK })
  @IsEnum(AccountType, { message: 'Tipo de cuenta inválido.' })
  type: AccountType;

  @ApiPropertyOptional({ enum: Currency, default: Currency.BOB })
  @IsOptional()
  @IsEnum(Currency, { message: 'Moneda inválida. Usa BOB o USD.' })
  currency?: Currency;

  @ApiPropertyOptional({ example: 1500, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El saldo inicial debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0, { message: 'El saldo inicial no puede ser negativo.' })
  initialBalance?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isBusinessCapital?: boolean;

  @ApiPropertyOptional({ example: '#10b981' })
  @IsOptional()
  @IsHexColor({ message: 'El color debe ser un código hexadecimal válido.' })
  color?: string;

  @ApiPropertyOptional({ example: 'landmark' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  icon?: string;
}
