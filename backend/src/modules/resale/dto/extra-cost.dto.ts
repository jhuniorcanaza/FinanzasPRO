import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class AddExtraCostDto {
  @ApiProperty({ example: 'Pasajes para recoger / entregar' })
  @IsString()
  @IsNotEmpty({ message: 'La descripción del costo extra es obligatoria.' })
  @MaxLength(140)
  description: string;

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser un número válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiProperty({ description: 'UUID de la cuenta desde donde se pagó (ej. Efectivo)' })
  @IsUUID('4', { message: 'Selecciona una cuenta válida.' })
  accountId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString({}, { message: 'Fecha inválida.' })
  date?: string;
}

export class LinkExpenseDto {
  @ApiProperty({
    description: 'UUID de un gasto personal ya registrado para vincularlo al equipo',
  })
  @IsUUID('4', { message: 'Selecciona un gasto válido.' })
  transactionId: string;
}
