import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Currency, ResaleStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class PaymentSplitDto {
  @ApiProperty({ description: 'UUID de la cuenta usada en este pago parcial' })
  @IsUUID('4', { message: 'Cuenta inválida en el pago dividido.' })
  accountId: string;

  @ApiProperty({ example: 500 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto del pago dividido debe ser válido.' },
  )
  @Min(0.01, { message: 'Cada parte del pago debe ser mayor a 0.' })
  amount: number;
}

export class InitialExtraCostDto {
  @ApiProperty({ example: 'Pasajes recogida' })
  @IsString()
  @IsNotEmpty({ message: 'Describe el costo extra.' })
  @MaxLength(140)
  description: string;

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto del costo extra debe ser válido.' },
  )
  @Min(0.01, { message: 'El monto del costo extra debe ser mayor a 0.' })
  amount: number;

  @ApiProperty({ description: 'UUID de la cuenta con la que pagaste el costo extra' })
  @IsUUID('4', { message: 'Cuenta del costo extra inválida.' })
  accountId: string;
}

export class CreateResaleItemDto {
  @ApiProperty({ example: 'Alexa Echo Dot 5ta Gen' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del equipo es obligatorio.' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(100, { message: 'El nombre no puede superar los 100 caracteres.' })
  name: string;

  @ApiPropertyOptional({ example: 'Facebook Marketplace' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiPropertyOptional({ example: 'Color azul, incluye caja y cargador original' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ description: 'URL pública de foto en Supabase Storage' })
  @IsOptional()
  @IsUrl({}, { message: 'URL de imagen inválida.' })
  @MaxLength(600)
  imageUrl?: string;

  @ApiPropertyOptional({
    enum: [ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED],
    default: ResaleStatus.IN_STOCK,
  })
  @IsOptional()
  @IsIn([ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED], {
    message: 'Estado inicial inválido.',
  })
  status?: 'IN_STOCK' | 'IN_REPAIR' | 'RESERVED';

  @ApiPropertyOptional({
    example: 4,
    default: 1,
    description: 'Cantidad de unidades compradas en este lote (1 si es unidad individual)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad mínima es 1 unidad.' })
  @Max(10000, { message: 'La cantidad máxima permitida es 10,000 unidades.' })
  quantity?: number;

  @ApiProperty({ example: 1350, description: 'Precio TOTAL pagado por la compra (todas las unidades)' })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El precio de compra debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El precio de compra debe ser mayor a 0.' })
  purchasePrice: number;

  @ApiPropertyOptional({
    default: true,
    description:
      'true = descontar la compra de una cuenta hoy; false = stock inicial que ya tenías comprado antes de usar Finly',
  })
  @IsOptional()
  @IsBoolean()
  deductFromAccount?: boolean;

  @ApiPropertyOptional({
    enum: Currency,
    description: 'Moneda cuando se registra stock previo sin descontar de una cuenta',
  })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiPropertyOptional({ description: 'UUID de la cuenta con la que pagaste el equipo (ej. BCP)' })
  @ValidateIf(
    (obj) =>
      obj.deductFromAccount !== false &&
      (!Array.isArray(obj.paymentSplits) || obj.paymentSplits.length === 0),
  )
  @IsUUID('4', { message: 'Selecciona la cuenta de pago.' })
  purchaseAccountId?: string;

  @ApiPropertyOptional({
    type: [PaymentSplitDto],
    description:
      'Opcional: divide el pago de la compra entre 2 o más cuentas de la misma moneda (ej. parte Efectivo + parte BCP/QR).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentSplitDto)
  paymentSplits?: PaymentSplitDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de compra inválida.' })
  purchaseDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;

  @ApiPropertyOptional({ type: [InitialExtraCostDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InitialExtraCostDto)
  initialExtraCosts?: InitialExtraCostDto[];
}
