import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ServiceDetailItemDto {
  @ApiProperty({ example: 'Número de cuenta' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  label: string;

  @ApiProperty({ example: '251786292' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  value: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  secret?: boolean;
}

export class CreateRecurringExpenseDto {
  @ApiProperty({ example: 'Internet Hogar' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre del servicio o gasto fijo es obligatorio.' })
  @MinLength(2)
  @MaxLength(60)
  name: string;

  @ApiProperty({ example: 180, description: 'Monto fijo o monto promedio estimado (para servicios variables como luz/gas)' })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto debe ser válido (máximo 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({ enum: ['FIXED', 'VARIABLE'], default: 'FIXED' })
  @IsOptional()
  @IsIn(['FIXED', 'VARIABLE'], {
    message: 'El tipo de tarifa debe ser FIXED (fijo) o VARIABLE (consumo).',
  })
  billingType?: 'FIXED' | 'VARIABLE';

  @ApiPropertyOptional({ enum: Currency, default: Currency.BOB })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiPropertyOptional({ example: 5, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'El día del mes debe estar entre 1 y 31.' })
  @Max(31, { message: 'El día del mes debe estar entre 1 y 31.' })
  dayOfMonth?: number;

  @ApiPropertyOptional({
    description: 'Próxima fecha de vencimiento (útil si ya tienes 1 o 2 meses atrasados)',
  })
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de vencimiento inválida.' })
  nextDueDate?: string;

  @ApiPropertyOptional({ example: 'https://tienda.nube.entel.bo/facturas' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  paymentUrl?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Marca si el servicio es de cobro/débito automático (ej. Google One, Netflix)',
  })
  @IsOptional()
  @IsBoolean()
  isAutoDebit?: boolean;

  @ApiPropertyOptional({
    type: [ServiceDetailItemDto],
    description: 'Datos del servicio copiables (NUS, N° Cuenta, Instancia, ID Usuario, Contraseña)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => ServiceDetailItemDto)
  serviceDetails?: ServiceDetailItemDto[];

  @ApiPropertyOptional({ example: 'Código cliente / medidor 123456' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  accountId?: string;
}

export class UpdateRecurringExpenseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @ApiPropertyOptional({ enum: ['FIXED', 'VARIABLE'] })
  @IsOptional()
  @IsIn(['FIXED', 'VARIABLE'])
  billingType?: 'FIXED' | 'VARIABLE';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextDueDate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @IsString()
  @MaxLength(300)
  paymentUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAutoDebit?: boolean;

  @ApiPropertyOptional({ type: [ServiceDetailItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => ServiceDetailItemDto)
  serviceDetails?: ServiceDetailItemDto[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_obj, val) => val !== null)
  @IsUUID('4')
  accountId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PayRecurringExpenseDto {
  @ApiProperty({
    example: 142.5,
    description: 'Monto EXACTO pagado (puede variar del estimado o sumar 2 meses juntos)',
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El monto pagado debe ser válido (máx. 2 decimales).' },
  )
  @Min(0.01, { message: 'El monto pagado debe ser mayor a 0.' })
  amount: number;

  @ApiPropertyOptional({
    description:
      'UUID de la cuenta o banco desde donde pagaste (opcional si alreadyRecorded es true)',
  })
  @ValidateIf((obj: PayRecurringExpenseDto) => !obj.alreadyRecorded)
  @IsUUID('4', { message: 'Selecciona la cuenta con la que pagaste.' })
  accountId?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Si true, solo marca el servicio pagado y avanza el vencimiento sin descontar saldo ni crear gasto duplicado',
  })
  @IsOptional()
  @IsBoolean()
  alreadyRecorded?: boolean;

  @ApiPropertyOptional({
    example: 1,
    default: 1,
    description: 'Cantidad de meses que cubre este pago (ej. 2 si pagaste 2 meses acumulados juntos)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  monthsCovered?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ example: 'Factura octubre + noviembre' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Ruta(s) privada(s) de comprobante QR y/o factura PDF en Supabase Storage',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1200)
  receiptUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  paidAt?: string;
}
