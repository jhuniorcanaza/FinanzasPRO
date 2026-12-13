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
import { Currency, ResaleStatus } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CreateResaleItemDto } from './dto/create-resale-item.dto';
import { AddExtraCostDto, LinkExpenseDto } from './dto/extra-cost.dto';
import { SellResaleItemDto } from './dto/sell-resale-item.dto';
import { UpdateResaleItemDto } from './dto/update-resale-item.dto';
import { ResaleService } from './resale.service';

@ApiTags('Inventario y Reventas (Marketplace)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('resale')
export class ResaleController {
  constructor(private readonly resaleService: ResaleService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar equipos de reventa y resumen de ganancias (hoy/semana/mes) y capital en stock',
  })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'currency', required: false, enum: Currency })
  @ApiQuery({ name: 'search', required: false })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: 'ALL' | 'ACTIVE' | ResaleStatus,
    @Query('currency') currency?: Currency,
    @Query('search') search?: string,
  ) {
    return this.resaleService.findAll(
      user.id,
      { status, currency, search },
      user.timezone,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ver ficha completa y desglose financiero de un equipo' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.resaleService.findOne(user.id, id);
  }

  @Post()
  @ApiOperation({
    summary: 'Registrar compra de equipo (descuenta de tu cuenta y opcionalmente pasajes/costos iniciales)',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateResaleItemDto,
  ) {
    return this.resaleService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar nombre, foto, estado o notas de un equipo' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateResaleItemDto,
  ) {
    return this.resaleService.update(user.id, id, dto);
  }

  @Post(':id/extra-costs')
  @ApiOperation({
    summary: 'Agregar costo extra a un equipo (ej. pasajes, cargador, reparación)',
  })
  addExtraCost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddExtraCostDto,
  ) {
    return this.resaleService.addExtraCost(user.id, id, dto);
  }

  @Post(':id/link-expense')
  @ApiOperation({
    summary: 'Vincular un gasto personal ya registrado como costo de este equipo sin duplicar',
  })
  linkExistingExpense(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: LinkExpenseDto,
  ) {
    return this.resaleService.linkExistingExpense(user.id, id, dto);
  }

  @Delete(':id/extra-costs/:transactionId')
  @ApiOperation({
    summary: 'Eliminar costo extra y devolver el dinero a la cuenta correspondiente',
  })
  removeExtraCost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('transactionId', new ParseUUIDPipe()) transactionId: string,
  ) {
    return this.resaleService.removeExtraCost(user.id, id, transactionId);
  }

  @Post(':id/sell')
  @ApiOperation({
    summary:
      'Vender 1 o más unidades de un producto/lote, acreditar el pago y calcular ganancia neta real',
  })
  sell(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SellResaleItemDto,
  ) {
    return this.resaleService.sell(user.id, id, dto);
  }

  @Delete(':id/sales/:saleId')
  @ApiOperation({
    summary:
      'Revertir una venta parcial específica, devolver unidades al stock y restaurar el saldo del banco',
  })
  revertSingleSale(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('saleId', new ParseUUIDPipe()) saleId: string,
  ) {
    return this.resaleService.revertSaleById(user.id, id, saleId);
  }

  @Post(':id/revert-sale')
  @ApiOperation({
    summary:
      'Revertir la última venta registrada y regresar las unidades a stock restaurando el saldo del banco',
  })
  revertSale(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.resaleService.revertSale(user.id, id);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar equipo y revertir todos sus movimientos en las cuentas asociadas',
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.resaleService.remove(user.id, id);
  }
}
