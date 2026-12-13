import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class AiHistoryItemDto {
  @IsIn(['user', 'assistant'])
  role: 'user' | 'assistant';

  @IsString()
  @MaxLength(400)
  text: string;
}

export class AiChatDto {
  @ApiPropertyOptional({
    example: 'Hoy gasté 4 Bs en pasaje al ir a recoger a mi pareja',
    description: 'Mensaje de texto para Finly IA (máx. 350 caracteres)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(350, {
    message: 'El mensaje es muy largo (máximo 350 caracteres).',
  })
  message?: string;

  @ApiPropertyOptional({
    description: 'Nota de voz codificada en base64 (sin prefijo data:...;base64,)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(3_200_000, {
    message: 'El audio es demasiado grande (máximo 20 segundos).',
  })
  audioBase64?: string;

  @ApiPropertyOptional({
    example: 'audio/webm',
    description: 'Tipo MIME del audio grabado',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  audioMimeType?: string;

  @ApiPropertyOptional({
    type: [AiHistoryItemDto],
    description: 'Últimos mensajes de contexto (máximo 4)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => AiHistoryItemDto)
  history?: AiHistoryItemDto[];
}
