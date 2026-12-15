import { Currency, TransactionScope, TransactionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export type PeriodFilter = 'today' | 'week' | 'month' | 'all' | 'custom';

export class QueryTransactionsDto {
  @IsOptional()
  @IsIn(['today', 'week', 'month', 'all', 'custom'])
  period?: PeriodFilter;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @IsOptional()
  @IsIn(['ALL', 'PERSONAL', 'RESALE', 'TRANSFER', 'ADJUSTMENT'])
  scope?: 'ALL' | TransactionScope;

  @IsOptional()
  @IsUUID('4')
  accountId?: string;

  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit?: number;
}
