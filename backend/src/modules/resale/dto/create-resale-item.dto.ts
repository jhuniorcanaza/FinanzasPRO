import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ResaleStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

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

  @ApiProperty({ example: 200 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El precio de compra debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El precio de compra debe ser mayor a 0.' })
  purchasePrice: number;

  @ApiProperty({ description: 'UUID de la cuenta con la que pagaste el equipo (ej. BCP)' })
  @IsUUID('4', { message: 'Selecciona la cuenta de pago.' })
  purchaseAccountId: string;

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
