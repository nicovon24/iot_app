import { Module } from '@nestjs/common';
import { EntitiesModule } from '../entities/entities.module';
import { ThingsboardModule } from '../thingsboard/thingsboard.module';
import { FleetSummaryController } from './fleet-summary.controller';
import { FleetSummaryService } from './fleet-summary.service';

@Module({
  imports: [EntitiesModule, ThingsboardModule],
  controllers: [FleetSummaryController],
  providers: [FleetSummaryService],
})
export class FleetModule {}
