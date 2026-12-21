import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { AppSession } from '../auth/auth.service';
import { CurrentSession } from '../common/decorators/current-session.decorator';
import { FleetEntityType, FleetSummaryPage, FleetSummaryService } from './fleet-summary.service';

class FleetSummaryQuery {
  @IsIn(['DEVICE', 'ASSET'])
  type!: FleetEntityType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsString()
  textSearch?: string;
}

@ApiTags('fleet')
@ApiSecurity('session-token')
@Controller('fleet/summary')
export class FleetSummaryController {
  constructor(private readonly fleet: FleetSummaryService) {}

  @Get()
  @ApiOperation({ summary: 'Bounded, customer-scoped fleet map page' })
  get(
    @CurrentSession() session: AppSession,
    @Query() query: FleetSummaryQuery,
  ): Promise<FleetSummaryPage> {
    return this.fleet.list(session, query.type, {
      page: query.page ?? 0,
      pageSize: query.pageSize ?? 100,
      ...(query.textSearch ? { textSearch: query.textSearch } : {}),
    });
  }
}
