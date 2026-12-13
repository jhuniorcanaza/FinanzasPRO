import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Currency, DebtStatus } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { DebtsService } from './debts.service';
import { CreateDebtDto, PayDebtDto } from './dto/debt.dto';

@ApiTags('Deudas (Me deben / Debo)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('debts')
export class DebtsController {
  constructor(private readonly debtsService: DebtsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar deudas por cobrar y por pagar' })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'currency', required: false, enum: Currency })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: 'ALL' | DebtStatus,
    @Query('currency') currency?: Currency,
  ) {
    return this.debtsService.findAll(user.id, { status, currency });
  }

  @Post()
  @ApiOperation({ summary: 'Registrar nueva deuda (me deben o debo)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDebtDto) {
    return this.debtsService.create(user.id, dto);
  }

  @Post(':id/pay')
  @ApiOperation({ summary: 'Registrar cobro o abono de deuda (ACID en cuenta opcional)' })
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PayDebtDto,
  ) {
    return this.debtsService.pay(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar registro de deuda' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.debtsService.remove(user.id, id);
  }
}
