import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { AiService } from './ai.service';
import { AiChatDto } from './dto/ai-chat.dto';

@ApiTags('Finly IA (Voz y Texto)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('status')
  @ApiOperation({ summary: 'Consultar disponibilidad y cuota diaria de Finly IA' })
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.aiService.getStatus(user);
  }

  @Post('chat')
  @Throttle({
    short: { limit: 3, ttl: 5_000 },
    default: { limit: 15, ttl: 60_000 },
  })
  @ApiOperation({
    summary:
      'Enviar consulta de texto o nota de voz a Finly IA (solo finanzas e inventario)',
  })
  chat(@CurrentUser() user: AuthenticatedUser, @Body() dto: AiChatDto) {
    return this.aiService.chat(user, dto);
  }
}
