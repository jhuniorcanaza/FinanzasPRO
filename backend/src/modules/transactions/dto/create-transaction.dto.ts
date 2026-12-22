import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTransactionDto {
  @ApiProperty({ enum: ['INCOME', 'EXPENSE'], example: 'EXPENSE' })
  @IsIn(['INCOME', 'EXPENSE'], {
    message: 'El tipo debe ser INCOME (ingreso) o EXPENSE (egreso).',
  })
  type: 'INCOME' | 'EXPENSE';

  @ApiProperty({ example: 15.5 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiProperty({ description: 'UUID de la cuenta o banco usado' })
  @IsUUID('4', { message: 'Selecciona una cuenta válida.' })
  accountId: string;

  @ApiPropertyOptional({ description: 'UUID de la categoría (ej. Pasajes)' })
  @IsOptional()
  @IsUUID('4', { message: 'Categoría inválida.' })
  categoryId?: string;

  @ApiPropertyOptional({ example: 'Pasajes micro al centro' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  description?: string;

  @ApiPropertyOptional({ example: 'Ida y vuelta' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional({ example: '2026-12-13T14:00:00.000Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Fecha inválida.' })
  date?: string;

  @ApiPropertyOptional({
    example: 'user-uuid/1797199999-abc123.jpg',
    description: 'Ruta(s) privada(s) del comprobante QR / factura PDF en Supabase Storage',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1200)
  receiptUrl?: string;
}
