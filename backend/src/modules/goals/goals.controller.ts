import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import {
  ContributeGoalDto,
  SpendGoalDto,
  WithdrawGoalDto,
} from './dto/goal-movement.dto';
import { CreateGoalDto, UpdateGoalDto } from './dto/goal.dto';
import {
  CreateRecurringExpenseDto,
  PayRecurringExpenseDto,
  UpdateRecurringExpenseDto,
} from './dto/recurring-expense.dto';
import { GoalsService } from './goals.service';

@ApiTags('Objetivos, Gastos Fijos y Límite Diario')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('goals')
export class GoalsController {
  constructor(private readonly goalsService: GoalsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Obtener objetivos, gastos fijos, semáforo de límite diario y sugerencias de ahorro',
  })
  @ApiQuery({ name: 'currency', required: false, enum: Currency })
  getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('currency') currency?: Currency,
  ) {
    return this.goalsService.getOverview(
      user.id,
      currency ?? Currency.BOB,
      user.timezone,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Crear nuevo objetivo de ahorro (ej. celular gama alta)' })
  createGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGoalDto,
  ) {
    return this.goalsService.createGoal(user.id, dto, user.timezone);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar objetivo, fecha meta o pausar/reanudar' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateGoalDto,
  ) {
    return this.goalsService.updateGoal(user.id, id, dto, user.timezone);
  }

  @Post(':id/contribute')
  @ApiOperation({ summary: 'Aportar ahorro a una meta (apartando desde una cuenta o externo)' })
  contribute(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ContributeGoalDto,
  ) {
    return this.goalsService.contribute(user.id, id, dto, user.timezone);
  }

  @Post(':id/withdraw')
  @ApiOperation({ summary: 'Retirar dinero ahorrado de una meta' })
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WithdrawGoalDto,
  ) {
    return this.goalsService.withdraw(user.id, id, dto, user.timezone);
  }

  @Post(':id/spend')
  @ApiOperation({
    summary:
      'Disponer del ahorro para comprar/concretar la meta (devuelve sobrante o cubre diferencia y cierra la meta como comprada)',
  })
  spend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SpendGoalDto,
  ) {
    return this.goalsService.spend(user.id, id, dto, user.timezone);
  }

  @Post(':id/unspend')
  @ApiOperation({
    summary:
      'Deshacer la compra de una meta concretada (revierte sobrante o diferencia en cuenta y devuelve el ahorro al objetivo)',
  })
  unspend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.goalsService.unspend(user.id, id, user.timezone);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar un objetivo de ahorro (devuelve automáticamente el saldo apartado a sus cuentas de origen)' })
  @ApiQuery({ name: 'returnToOrigin', required: false, type: Boolean })
  removeGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('returnToOrigin') returnToOrigin?: string,
  ) {
    const shouldReturn =
      returnToOrigin === undefined
        ? true
        : returnToOrigin !== 'false' && returnToOrigin !== '0';
    return this.goalsService.removeGoal(user.id, id, shouldReturn);
  }

  // Recurring fixed & variable services/bills
  @Post('recurring')
  @ApiOperation({ summary: 'Agregar servicio o pago mensual (fijo o variable por consumo)' })
  createRecurring(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRecurringExpenseDto,
  ) {
    return this.goalsService.createRecurring(user.id, dto, user.timezone);
  }

  @Patch('recurring/:id')
  @ApiOperation({ summary: 'Editar o activar/desactivar servicio o pago mensual' })
  updateRecurring(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRecurringExpenseDto,
  ) {
    return this.goalsService.updateRecurring(user.id, id, dto, user.timezone);
  }

  @Post('recurring/:id/pay')
  @ApiOperation({
    summary: 'Registrar pago real de servicio (monto exacto + 1 o varios meses acumulados)',
  })
  payRecurring(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PayRecurringExpenseDto,
  ) {
    return this.goalsService.payRecurring(user.id, id, dto, user.timezone);
  }

  @Delete('recurring/:id')
  @ApiOperation({ summary: 'Eliminar un servicio o gasto fijo mensual' })
  removeRecurring(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.goalsService.removeRecurring(user.id, id);
  }
}
