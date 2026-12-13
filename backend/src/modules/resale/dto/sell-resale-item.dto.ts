import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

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
    example: 450,
    description: 'Monto TOTAL cobrado por esta venta (por las unidades vendidas ahora)',
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El precio de venta debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El precio de venta debe ser mayor a 0.' })
  salePrice: number;

  @ApiProperty({ description: 'Cuenta donde ingresó el pago (ej. Banco Unión)' })
  @IsUUID('4', { message: 'Selecciona la cuenta donde entró el pago.' })
  saleAccountId: string;

  @ApiPropertyOptional({ example: 'Carlos Mamani' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  buyerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de venta inválida.' })
  saleDate?: string;

  @ApiPropertyOptional({ example: 'Entregado en plaza principal, pagó por QR' })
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
