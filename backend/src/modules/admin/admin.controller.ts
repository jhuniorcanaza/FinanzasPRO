import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SubscriptionPlan, UserRole } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles, RolesGuard } from '../../common/guards/roles.guard';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { AdminService } from './admin.service';
import { UpdateUserAdminDto } from './dto/update-user-admin.dto';

@ApiTags('Administración SaaS (Solo ADMIN)')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Métricas globales de usuarios, planes y uso SaaS' })
  getOverview() {
    return this.adminService.getOverview();
  }

  @Get('users')
  @ApiOperation({ summary: 'Listar y filtrar cuentas de usuarios de la plataforma' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'plan', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'role', required: false })
  listUsers(
    @Query('search') search?: string,
    @Query('plan') plan?: 'ALL' | SubscriptionPlan,
    @Query('status') status?: 'ALL' | 'ACTIVE' | 'SUSPENDED',
    @Query('role') role?: 'ALL' | UserRole,
  ) {
    return this.adminService.listUsers({ search, plan, status, role });
  }

  @Patch('users/:id')
  @ApiOperation({
    summary: 'Cambiar plan (FREE/PRO), suspender/activar cuenta o cambiar rol',
  })
  updateUser(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserAdminDto,
  ) {
    return this.adminService.updateUser(admin.id, id, dto);
  }
}
