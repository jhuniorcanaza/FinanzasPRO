import { ApiPropertyOptional } from '@nestjs/swagger';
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
  ValidateIf,
} from 'class-validator';

export class UpdateTransactionDto {
  @ApiPropertyOptional({ enum: ['INCOME', 'EXPENSE'] })
  @IsOptional()
  @IsIn(['INCOME', 'EXPENSE'], {
    message: 'El tipo debe ser INCOME o EXPENSE.',
  })
  type?: 'INCOME' | 'EXPENSE';

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount?: number;

  @ApiPropertyOptional({ description: 'UUID de la cuenta o banco' })
  @IsOptional()
  @IsUUID('4', { message: 'Cuenta inválida.' })
  accountId?: string;

  @ApiPropertyOptional({
    description: 'UUID de la categoría o null para quitar categoría',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @IsUUID('4', { message: 'Categoría inválida.' })
  categoryId?: string | null;

  @ApiPropertyOptional({ example: 'Pasajes taxi' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  description?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({}, { message: 'Fecha inválida.' })
  date?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Ruta(s) privada(s) del comprobante QR / factura PDF o null para quitarlo',
  })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @IsString()
  @MaxLength(1200)
  receiptUrl?: string | null;
}
