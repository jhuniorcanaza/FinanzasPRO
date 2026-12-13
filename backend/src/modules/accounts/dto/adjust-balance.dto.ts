import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class AdjustBalanceDto {
  @ApiProperty({ example: 420.5, description: 'Nuevo saldo real de la cuenta' })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El saldo debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0, { message: 'El saldo no puede ser negativo.' })
  newBalance: number;

  @ApiPropertyOptional({ example: 'Cuadre manual con efectivo en billetera' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  reason?: string;
}
