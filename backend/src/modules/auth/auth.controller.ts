import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Currency } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { AuthService } from './auth.service';

class UpdatePreferencesDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'El nombre no puede superar 80 caracteres.' })
  fullName?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(40, { message: 'El apodo no puede superar 40 caracteres.' })
  nickname?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== '')
  @IsString()
  @Matches(/^(https:\/\/[^\s]{10,600}|preset:[a-z0-9-]{2,40})$/, {
    message: 'Avatar inválido. Sube una foto o elige un avatar de la galería.',
  })
  avatarUrl?: string | null;

  @IsOptional()
  @IsEnum(Currency)
  defaultCurrency?: Currency;

  @IsOptional()
  @IsBoolean()
  resaleModuleEnabled?: boolean;

  @IsOptional()
  @IsString()
  timezone?: string;
}

@ApiTags('Auth & Perfil')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getProfile(user.id);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.authService.updatePreferences(user.id, dto);
  }
}
