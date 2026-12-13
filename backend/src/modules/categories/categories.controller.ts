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
import { CategoryType, Currency } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@ApiTags('Categorías y Presupuestos')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar categorías del usuario con avance de presupuesto mensual',
  })
  @ApiQuery({ name: 'type', required: false, enum: CategoryType })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('type') type?: CategoryType,
  ) {
    return this.categoriesService.findAll(user.id, type, user.timezone);
  }

  @Get('budgets')
  @ApiOperation({
    summary: 'Resumen de presupuestos mensuales por categoría y alertas activas',
  })
  @ApiQuery({ name: 'currency', required: false, enum: Currency })
  getBudgetsSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('currency') currency?: Currency,
  ) {
    return this.categoriesService.getBudgetsSummary(
      user.id,
      currency,
      user.timezone,
    );
  }

  @Post()
  @ApiOperation({ summary: 'Crear una nueva categoría personalizada' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categoriesService.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Editar nombre, color, ícono o presupuesto mensual de una categoría',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(user.id, id, dto, user.timezone);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar una categoría (los movimientos se conservan)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.categoriesService.remove(user.id, id);
  }
}
