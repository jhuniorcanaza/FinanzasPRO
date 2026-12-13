import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CategoryType } from '@prisma/client';
import {
  IsEnum,
  IsHexColor,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Pasajes' })
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la categoría es obligatorio.' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(40, { message: 'El nombre no puede superar los 40 caracteres.' })
  name: string;

  @ApiProperty({ enum: CategoryType, example: CategoryType.EXPENSE })
  @IsEnum(CategoryType, { message: 'Tipo de categoría inválido (INCOME o EXPENSE).' })
  type: CategoryType;

  @ApiPropertyOptional({ example: '#f59e0b' })
  @IsOptional()
  @IsHexColor({ message: 'El color debe ser hexadecimal válido.' })
  color?: string;

  @ApiPropertyOptional({ example: 'bus' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  icon?: string;
}
