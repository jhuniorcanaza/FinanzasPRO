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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import {
  PeriodFilter,
  QueryTransactionsDto,
} from './dto/query-transactions.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { TransactionsService } from './transactions.service';

@ApiTags('Movimientos (Ingresos y Egresos)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar movimientos con filtros (período, ámbito, banco, categoría)',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryTransactionsDto,
  ) {
    return this.transactionsService.findAll(user.id, query, user.timezone);
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Analítica de gastos por categoría, por banco y tendencia diaria',
  })
  getAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period?: PeriodFilter,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('currency') currency?: Currency,
    @Query('scope') scope?: 'PERSONAL' | 'ALL',
  ) {
    return this.transactionsService.getAnalytics(
      user.id,
      {
        period,
        startDate,
        endDate,
        currency,
        scope,
      },
      user.timezone,
    );
  }

  @Post()
  @ApiOperation({
    summary: 'Registrar un nuevo ingreso o gasto (actualiza saldo ACID)',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(user.id, dto, user.timezone);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Editar ingreso/gasto recalculando saldos de cuentas atómicamente',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactionsService.update(user.id, id, dto, user.timezone);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar ingreso/gasto y restaurar el saldo de la cuenta',
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.transactionsService.remove(user.id, id);
  }
}
