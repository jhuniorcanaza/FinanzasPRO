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
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { AccountsService } from './accounts.service';
import { AdjustBalanceDto } from './dto/adjust-balance.dto';
import { CreateAccountDto } from './dto/create-account.dto';
import { TransferDto } from './dto/transfer.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@ApiTags('Cuentas, Bancos y Traspasos')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar cuentas del usuario y resumen consolidado' })
  @ApiQuery({ name: 'includeArchived', required: false, type: Boolean })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.accountsService.findAll(user.id, includeArchived === 'true');
  }

  @Get('transfers/recent')
  @ApiOperation({ summary: 'Listar traspasos internos recientes' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getRecentTransfers(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number(limit) : 20;
    return this.accountsService.getRecentTransfers(
      user.id,
      Number.isFinite(parsedLimit) ? parsedLimit : 20,
    );
  }

  @Post('transfer')
  @ApiOperation({
    summary: 'Realizar traspaso atómico entre cuentas (ej. BCP -> Efectivo)',
  })
  transfer(@CurrentUser() user: AuthenticatedUser, @Body() dto: TransferDto) {
    return this.accountsService.transfer(user.id, dto);
  }

  @Delete('transfers/:transferId')
  @ApiOperation({ summary: 'Revertir un traspaso interno y restaurar saldos' })
  revertTransfer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('transferId', new ParseUUIDPipe()) transferId: string,
  ) {
    return this.accountsService.revertTransfer(user.id, transferId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ver detalle de una cuenta y sus últimos movimientos' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.accountsService.findOne(user.id, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crear una nueva cuenta (banco, efectivo, QR, etc.)' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAccountDto) {
    return this.accountsService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar nombre, tipo, color o capital de negocio' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.accountsService.update(user.id, id, dto);
  }

  @Post(':id/adjust')
  @ApiOperation({ summary: 'Ajustar saldo real de una cuenta registrando el ajuste' })
  adjustBalance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdjustBalanceDto,
  ) {
    return this.accountsService.adjustBalance(user.id, id, dto);
  }

  @Patch(':id/archive')
  @ApiOperation({ summary: 'Archivar cuenta conservando su historial' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.accountsService.setArchived(user.id, id, true);
  }

  @Patch(':id/restore')
  @ApiOperation({ summary: 'Restaurar una cuenta archivada' })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.accountsService.setArchived(user.id, id, false);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar una cuenta (solo si no tiene movimientos)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.accountsService.remove(user.id, id);
  }
}
