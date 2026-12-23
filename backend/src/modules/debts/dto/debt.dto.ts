import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Currency, DebtType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateDebtDto {
  @ApiProperty({ example: 'Carlos Mamani' })
  @IsString()
  @IsNotEmpty({ message: 'Ingresa el nombre de la persona.' })
  @MinLength(2)
  @MaxLength(80)
  personName: string;

  @ApiProperty({ enum: DebtType, example: DebtType.RECEIVABLE })
  @IsEnum(DebtType, { message: 'Tipo inválido (RECEIVABLE o PAYABLE).' })
  type: DebtType;

  @ApiProperty({ example: 250 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  totalAmount: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  paidAmount?: number;

  @ApiPropertyOptional({ enum: Currency, default: Currency.BOB })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Si true, refleja el movimiento inicial en accountId (descuenta al prestar / suma al recibir préstamo).',
  })
  @IsOptional()
  @IsBoolean()
  affectAccount?: boolean;

  @ApiPropertyOptional({
    description: 'Cuenta afectada al crear la deuda/préstamo cuando affectAccount es true.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Selecciona una cuenta válida.' })
  accountId?: string;
}

export class PayDebtDto {
  @ApiProperty({ example: 100 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El monto del abono debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({
    description:
      'Si seleccionas cuenta, suma/descuenta el abono automáticamente.',
  })
  @IsOptional()
  @IsUUID('4')
  accountId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class UpdateDebtDto {
  @ApiPropertyOptional({ example: 'Carlos Mamani' })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Ingresa el nombre de la persona.' })
  @MinLength(2)
  @MaxLength(80)
  personName?: string;

  @ApiPropertyOptional({ enum: DebtType })
  @IsOptional()
  @IsEnum(DebtType, { message: 'Tipo inválido (RECEIVABLE o PAYABLE).' })
  type?: DebtType;

  @ApiPropertyOptional({ example: 300 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  totalAmount?: number;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Fecha límite ISO o null para quitar fecha límite.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsDateString({}, { message: 'Ingresa una fecha límite válida.' })
  dueDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}
