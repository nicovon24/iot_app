import type { AlarmSeverity } from './alarm';
import type { EntityRef, PageData } from './entity';
import type { TelemetryLatest } from './telemetry';

export type FleetEntityType = 'DEVICE' | 'ASSET';

export interface FleetSummaryItem {
  entity: EntityRef;
  position: [number, number] | null;
  telemetry: TelemetryLatest;
  lastReportTs: number | null;
  connectivity: 'online' | 'offline' | 'unknown';
  severity: AlarmSeverity | null;
}

export interface FleetSummaryPage extends PageData<FleetSummaryItem> {
  page: number;
  pageSize: number;
}
