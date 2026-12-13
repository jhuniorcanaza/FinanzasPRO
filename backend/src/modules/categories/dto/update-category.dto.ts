import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsHexColor,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Transporte y Pasajes' })
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres.' })
  @MaxLength(40, { message: 'El nombre no puede superar los 40 caracteres.' })
  name?: string;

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
