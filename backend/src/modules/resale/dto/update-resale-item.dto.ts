import { ApiPropertyOptional } from '@nestjs/swagger';
import { ResaleStatus } from '@prisma/client';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateResaleItemDto {
  @ApiPropertyOptional({ example: 'Alexa Echo Dot 5ta Gen Azul' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== '')
  @IsUrl({}, { message: 'URL de imagen inválida.' })
  @MaxLength(600)
  imageUrl?: string | null;

  @ApiPropertyOptional({
    enum: [ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED],
  })
  @IsOptional()
  @IsIn([ResaleStatus.IN_STOCK, ResaleStatus.IN_REPAIR, ResaleStatus.RESERVED], {
    message: 'Estado inválido. Para vender usa el botón Vender.',
  })
  status?: 'IN_STOCK' | 'IN_REPAIR' | 'RESERVED';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(400)
  notes?: string | null;

  @ApiPropertyOptional({ example: '2026-12-20T14:30:00.000Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Fecha de compra inválida.' })
  purchaseDate?: string;
}
