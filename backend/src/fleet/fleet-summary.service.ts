import { Injectable } from '@nestjs/common';
import { AppSession } from '../auth/auth.service';
import { EntitiesService } from '../entities/entities.service';
import { ThingsboardClientService } from '../thingsboard/thingsboard-client.service';
import { EntityRef, TbAlarmSeverity, TbPageData, TelemetryLatest } from '../types';

export type FleetEntityType = 'DEVICE' | 'ASSET';
export type FleetConnectivity = 'online' | 'offline' | 'unknown';

export interface FleetSummaryItem {
  entity: EntityRef;
  position: [number, number] | null;
  telemetry: TelemetryLatest;
  lastReportTs: number | null;
  connectivity: FleetConnectivity;
  severity: TbAlarmSeverity | null;
}

export interface FleetSummaryPage extends TbPageData<FleetSummaryItem> {
  page: number;
  pageSize: number;
}

type LatestValue = { ts: number; value: string };
type EntityData = {
  entityId: { id: string };
  latest?: {
    TIME_SERIES?: Record<string, LatestValue>;
    ATTRIBUTE?: Record<string, LatestValue>;
  };
};
type AlarmData = {
  originator: { id: string };
  severity: TbAlarmSeverity;
  cleared?: boolean;
};

const SEVERITIES: TbAlarmSeverity[] = ['CRITICAL', 'MAJOR', 'MINOR', 'WARNING', 'INDETERMINATE'];
const ALARM_PAGE_SIZE = 500;

function coordinate(value: string | undefined, max: number): number | null {
  if (!value?.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && Math.abs(parsed) <= max ? parsed : null;
}

@Injectable()
export class FleetSummaryService {
  constructor(
    private readonly entities: EntitiesService,
    private readonly tb: ThingsboardClientService,
  ) {}

  async list(
    session: AppSession,
    type: FleetEntityType,
    options: { page: number; pageSize: number; textSearch?: string },
  ): Promise<FleetSummaryPage> {
    const page = await this.entities.list(type, session, options);
    const result = { ...page, page: options.page, pageSize: options.pageSize };
    if (page.data.length === 0) return { ...result, data: [] };

    // These ids come from the app's existing customer-hierarchy scope, not from a broad
    // tenant-wide query. A query response can only enrich rows from this authorized page.
    const ids = page.data.map((entity) => entity.id);
    const idSet = new Set(ids);
    const entityFilter = { type: 'entityList', entityType: type, entityList: ids };
    const [latestPage, alarmPage] = await Promise.all([
      this.tb.request<TbPageData<EntityData>>('POST', '/api/entitiesQuery/find', {
        entityFilter,
        pageLink: { page: 0, pageSize: ids.length },
        entityFields: [],
        latestValues: [
          { type: 'TIME_SERIES', key: 'latitude' },
          { type: 'TIME_SERIES', key: 'longitude' },
          ...(type === 'DEVICE' ? [{ type: 'ATTRIBUTE', key: 'active' }] : []),
        ],
        keyFilters: [],
      }),
      this.activeAlarms(entityFilter),
    ]);

    const latestById = new Map(latestPage.data.map((item) => [item.entityId.id, item]));
    const severityById = new Map<string, TbAlarmSeverity>();
    for (const alarm of alarmPage) {
      if (alarm.cleared || !idSet.has(alarm.originator.id)) continue;
      if (!SEVERITIES.includes(alarm.severity)) continue;
      const previous = severityById.get(alarm.originator.id);
      if (!previous || SEVERITIES.indexOf(alarm.severity) < SEVERITIES.indexOf(previous)) {
        severityById.set(alarm.originator.id, alarm.severity);
      }
    }

    return {
      ...result,
      data: page.data.map((entity): FleetSummaryItem => {
        const latest = latestById.get(entity.id)?.latest;
        const telemetry = Object.fromEntries(
          Object.entries(latest?.TIME_SERIES ?? {}).filter(
            ([key]) => key === 'latitude' || key === 'longitude',
          ),
        ) as TelemetryLatest;
        const lat = coordinate(telemetry.latitude?.value, 90);
        const lng = coordinate(telemetry.longitude?.value, 180);
        const active = latest?.ATTRIBUTE?.active?.value;
        return {
          entity,
          position: lat === null || lng === null ? null : [lat, lng],
          telemetry,
          lastReportTs: Math.max(0, ...Object.values(telemetry).map((item) => item.ts)) || null,
          connectivity:
            type === 'DEVICE'
              ? active === 'true'
                ? 'online'
                : active === 'false'
                  ? 'offline'
                  : 'unknown'
              : 'unknown',
          severity: severityById.get(entity.id) ?? null,
        };
      }),
    };
  }

  private async activeAlarms(entityFilter: {
    type: string;
    entityType: FleetEntityType;
    entityList: string[];
  }): Promise<AlarmData[]> {
    const alarms: AlarmData[] = [];
    let page = 0;
    while (true) {
      const result = await this.tb.request<TbPageData<AlarmData>>('POST', '/api/alarmsQuery/find', {
        entityFilter,
        pageLink: {
          page,
          pageSize: ALARM_PAGE_SIZE,
          statusList: ['ACTIVE'],
          sortOrder: {
            key: { type: 'ALARM_FIELD', key: 'createdTime' },
            direction: 'DESC',
          },
        },
        alarmFields: [{ type: 'ALARM_FIELD', key: 'severity' }],
        keyFilters: [],
      });
      alarms.push(...result.data);
      if (!result.hasNext) return alarms;
      page++;
    }
  }
}
