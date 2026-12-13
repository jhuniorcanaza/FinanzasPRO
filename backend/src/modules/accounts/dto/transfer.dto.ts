import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class TransferDto {
  @ApiProperty({ description: 'UUID de la cuenta origen' })
  @IsUUID('4', { message: 'Cuenta origen inválida.' })
  fromAccountId: string;

  @ApiProperty({ description: 'UUID de la cuenta destino' })
  @IsUUID('4', { message: 'Cuenta destino inválida.' })
  toAccountId: string;

  @ApiProperty({ example: 250, description: 'Monto que sale de la cuenta origen' })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({
    example: 35,
    description:
      'Solo necesario si origen y destino tienen distinta moneda (ej. BOB a USD).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    {
      message:
        'El monto destino debe ser un número válido (máximo 2 decimales).',
    },
  )
  @Min(0.01, { message: 'El monto destino debe ser mayor a 0.' })
  destinationAmount?: number;

  @ApiPropertyOptional({ example: 'Retiro de BCP a Efectivo para pasajes' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  description?: string;

  @ApiPropertyOptional({ example: 'Cajero plaza principal' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({ example: '2026-12-13T12:00:00.000Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Fecha inválida.' })
  date?: string;
}
