import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class ContributeGoalDto {
  @ApiProperty({ example: 150 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({
    default: true,
    description:
      'Si es true, descuenta el monto de accountId para apartarlo en la meta.',
  })
  @IsOptional()
  @IsBoolean()
  deductFromAccount?: boolean;

  @ApiPropertyOptional({
    description: 'UUID de la cuenta de donde apartas el ahorro',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Cuenta inválida.' })
  accountId?: string;

  @ApiPropertyOptional({ example: 'Ahorro semanal de ventas' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  notes?: string;
}

export class WithdrawGoalDto {
  @ApiProperty({ example: 100 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({
    description:
      'Si seleccionas una cuenta, devuelve el dinero retirado a esa cuenta.',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Cuenta destino inválida.' })
  accountId?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Si es true, devuelve el retiro automáticamente a las mismas cuentas desde donde ahorraste (ideal para ahorros mixtos Efectivo + Banco).',
  })
  @IsOptional()
  @IsBoolean()
  returnToOrigin?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(140)
  notes?: string;
}

export class SpendGoalDto {
  @ApiPropertyOptional({
    example: 4800,
    description:
      'Costo real de la compra/meta. Si se omite, se usa el 100% de lo ahorrado en la meta.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto gastado debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto gastado debe ser mayor a 0.' })
  actualAmount?: number;

  @ApiPropertyOptional({
    description:
      'Cuenta donde vuelve el sobrante (si salió más barato) o desde donde se cubre la diferencia (si costó más).',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Cuenta inválida.' })
  accountId?: string;

  @ApiPropertyOptional({ example: 'Celular comprado en tienda oficial' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  notes?: string;
}
