import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ResaleStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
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

export class SalePaymentSplitDto {
  @ApiProperty({ description: 'UUID de la cuenta donde ingresa o sale esta parte del dinero' })
  @IsUUID('4', { message: 'Cuenta inválida en el pago dividido.' })
  accountId: string;

  @ApiProperty({ example: 900 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto del pago dividido debe ser válido.' },
  )
  @Min(0.01, { message: 'Cada parte del pago debe ser mayor a 0.' })
  amount: number;
}

export class DeliveryCostDto {
  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'El costo de entrega debe ser mayor a 0.' })
  amount: number;

  @ApiProperty({ description: 'Cuenta usada para el gasto de entrega (ej. Efectivo)' })
  @IsUUID('4', { message: 'Cuenta de entrega inválida.' })
  accountId: string;

  @ApiPropertyOptional({ example: 'Pasajes entrega al comprador' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  description?: string;
}

export class TradeInItemDto {
  @ApiProperty({ example: 'Mando PlayStation 5 DualSense' })
  @IsString()
  @IsNotEmpty({ message: 'Ingresa el nombre del equipo recibido en permuta.' })
  @MinLength(2, { message: 'El nombre del equipo recibido debe tener al menos 2 caracteres.' })
  @MaxLength(100)
  name: string;

  @ApiProperty({
    example: 550,
    description: 'Valor acordado de toma del equipo recibido (será su costo base al entrar a stock)',
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El valor de toma debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El valor del producto recibido debe ser mayor a 0.' })
  value: number;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La cantidad del equipo recibido debe ser un número entero.' })
  @Min(1)
  @Max(10000)
  quantity?: number;

  @ApiPropertyOptional({
    enum: [ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED],
    default: ResaleStatus.IN_STOCK,
  })
  @IsOptional()
  @IsIn([ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED])
  status?: 'IN_STOCK' | 'IN_REPAIR' | 'RESERVED';

  @ApiPropertyOptional({ description: 'URL pública de foto del producto recibido' })
  @IsOptional()
  @IsUrl({}, { message: 'URL de imagen del producto permutado inválida.' })
  @MaxLength(600)
  imageUrl?: string;

  @ApiPropertyOptional({ example: 'Sin caja, excelente estado, probado al momento' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

export class SellResaleItemDto {
  @ApiPropertyOptional({
    example: 1,
    default: 1,
    description: 'Cantidad de unidades vendidas en esta operación',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La cantidad vendida debe ser un número entero.' })
  @Min(1, { message: 'Debes vender al menos 1 unidad.' })
  @Max(10000, { message: 'Cantidad inválida.' })
  quantity?: number;

  @ApiProperty({
    example: 1900,
    description:
      'Valor TOTAL de la venta (si hay permuta: valor del equipo recibido + dinero recibido, o valor recibido - aumento pagado)',
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El precio de venta debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El precio de venta debe ser mayor a 0.' })
  salePrice: number;

  @ApiPropertyOptional({ description: 'Cuenta donde ingresó el pago (ej. Banco Unión)' })
  @ValidateIf(
    (obj) =>
      !obj.tradeIn &&
      (!Array.isArray(obj.paymentSplits) || obj.paymentSplits.length === 0),
  )
  @IsUUID('4', { message: 'Selecciona la cuenta donde entró el pago.' })
  saleAccountId?: string;

  @ApiPropertyOptional({
    type: [SalePaymentSplitDto],
    description:
      'Opcional: divide el dinero cobrado entre 2 o más cuentas (ej. Efectivo + QR o Capital de Negocio + Cuenta Personal).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalePaymentSplitDto)
  paymentSplits?: SalePaymentSplitDto[];

  @ApiPropertyOptional({
    type: TradeInItemDto,
    description: 'Opcional: producto que entrega el cliente en parte de pago (permuta)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => TradeInItemDto)
  tradeIn?: TradeInItemDto;

  @ApiPropertyOptional({
    enum: ['RECEIVE', 'EVEN', 'PAY'],
    description:
      'Solo para permutas: RECEIVE = el cliente te aumenta dinero; EVEN = mano a mano (0 Bs); PAY = tú aumentas dinero por un equipo superior.',
  })
  @IsOptional()
  @IsIn(['RECEIVE', 'EVEN', 'PAY'])
  tradeInCashMode?: 'RECEIVE' | 'EVEN' | 'PAY';

  @ApiPropertyOptional({
    example: 700,
    description: 'Solo si tradeInCashMode = PAY: monto de dinero que TÚ aumentas al cliente.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  cashPaidExtra?: number;

  @ApiPropertyOptional({
    description: 'Solo si tradeInCashMode = PAY: cuenta desde donde pagas tu aumento (si no divides)',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Selecciona la cuenta desde donde pagas la diferencia.' })
  cashPaidAccountId?: string;

  @ApiPropertyOptional({
    type: [SalePaymentSplitDto],
    description: 'Solo si tradeInCashMode = PAY: divide tu aumento entre 2 o más cuentas (Efectivo + QR).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalePaymentSplitDto)
  cashPaidSplits?: SalePaymentSplitDto[];

  @ApiPropertyOptional({ example: 'Carlos Mamani' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de venta inválida.' })
  saleDate?: string;

  @ApiPropertyOptional({ example: 'Permuta en plaza principal, pagó parte QR y efectivo' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({ type: DeliveryCostDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryCostDto)
  deliveryCost?: DeliveryCostDto;
}
