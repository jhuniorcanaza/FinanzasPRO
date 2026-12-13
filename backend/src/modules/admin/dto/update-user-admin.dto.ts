import { ApiPropertyOptional } from '@nestjs/swagger';
import { SubscriptionPlan, UserRole } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class UpdateUserAdminDto {
  @ApiPropertyOptional({ enum: SubscriptionPlan })
  @IsOptional()
  @IsEnum(SubscriptionPlan, { message: 'Plan inválido (FREE o PRO).' })
  plan?: SubscriptionPlan;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole, { message: 'Rol inválido (USER o ADMIN).' })
  role?: UserRole;

  @ApiPropertyOptional({ description: 'Activar o suspender acceso del usuario' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Habilitar o deshabilitar módulo de Inventario' })
  @IsOptional()
  @IsBoolean()
  resaleModuleEnabled?: boolean;
}
