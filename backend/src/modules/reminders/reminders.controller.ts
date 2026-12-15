import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CreateReminderDto, UpdateReminderDto } from './dto/reminder.dto';
import { RemindersService } from './reminders.service';

@ApiTags('Recordatorios y Notificaciones')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get()
  @ApiOperation({ summary: 'Listar recordatorios manuales y alertas automáticas de servicios y deudas' })
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.remindersService.findAll(user.id, user.timezone);
  }

  @Post()
  @ApiOperation({ summary: 'Crear nuevo recordatorio' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReminderDto,
  ) {
    return this.remindersService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar o activar/desactivar un recordatorio' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateReminderDto,
  ) {
    return this.remindersService.update(user.id, id, dto);
  }

  @Post(':id/acknowledge')
  @ApiOperation({ summary: 'Marcar recordatorio como visto (reprograma si es repetitivo)' })
  acknowledge(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.remindersService.acknowledge(user.id, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar recordatorio' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.remindersService.remove(user.id, id);
  }
}
