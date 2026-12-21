import { BadGatewayException, Injectable } from '@nestjs/common';
import { AppSession } from '../auth/auth.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  applyClientSidePagination,
  buildPageParams,
  EntitiesService,
} from '../entities/entities.service';
import { ThingsboardClientService } from '../thingsboard/thingsboard-client.service';
import { EntityType, TbAlarm, TbAlarmSeverity, TbAlarmStatus, TbPageData } from '../types';

interface AlarmQueryRow {
  id: TbAlarm['id'];
  originator: TbAlarm['originator'];
  type: string;
  severity: TbAlarmSeverity;
  status?: TbAlarmStatus;
  startTs?: number;
  endTs?: number;
  ackTs?: number;
  clearTs?: number;
  createdTime?: number;
  acknowledged?: boolean;
  cleared?: boolean;
  latest?: {
    ALARM_FIELD?: Record<string, { value: string }>;
    ENTITY_FIELD?: Record<string, { value: string }>;
  };
}

interface AlarmPartition {
  type: 'DEVICE' | 'ASSET';
  ids: string[];
  searchStatus: 'ACTIVE' | 'CLEARED';
}

function isAlarmStatus(value: unknown): value is TbAlarmStatus {
  return (
    value === 'ACTIVE_UNACK' ||
    value === 'ACTIVE_ACK' ||
    value === 'CLEARED_UNACK' ||
    value === 'CLEARED_ACK'
  );
}

function toAlarm(row: AlarmQueryRow): TbAlarm {
  const status = row.status ?? row.latest?.ALARM_FIELD?.status?.value;
  const resolvedStatus: TbAlarmStatus = isAlarmStatus(status)
    ? status
    : `${row.cleared ? 'CLEARED' : 'ACTIVE'}_${row.acknowledged ? 'ACK' : 'UNACK'}`;
  return {
    id: row.id,
    originator: row.originator,
    type: row.type,
    severity: row.severity,
    status: resolvedStatus,
    startTs: row.startTs ?? Number(row.latest?.ALARM_FIELD?.startTs?.value ?? row.createdTime ?? 0),
    endTs: row.endTs ?? 0,
    ackTs: row.ackTs ?? 0,
    clearTs: row.clearTs ?? 0,
    ...(row.latest?.ENTITY_FIELD?.name?.value
      ? { originatorName: row.latest.ENTITY_FIELD.name.value }
      : {}),
  };
}

@Injectable()
export class AlarmsService {
  constructor(
    private readonly tb: ThingsboardClientService,
    private readonly entitiesService: EntitiesService,
  ) {}

  /** Per-entity alarm reads retain the existing ThingsBoard REST contract. */
  async getForEntity(
    entityId: string,
    entityType: EntityType,
    pagination?: PaginationQueryDto,
  ): Promise<TbPageData<TbAlarm>> {
    const query = buildPageParams(pagination);
    return this.tb.request<TbPageData<TbAlarm>>(
      'GET',
      `/api/alarm/${entityType}/${entityId}?${query}`,
    );
  }

  private async queryPartition(
    partition: AlarmPartition,
    page: number,
    pageSize: number,
    severity?: TbAlarmSeverity,
  ): Promise<TbPageData<AlarmQueryRow>> {
    const result = await this.tb.request<TbPageData<AlarmQueryRow>>(
      'POST',
      '/api/alarmsQuery/find',
      {
        entityFilter: {
          type: 'entityList',
          entityType: partition.type,
          entityList: partition.ids,
        },
        pageLink: {
          page,
          pageSize,
          statusList: [partition.searchStatus],
          searchPropagatedAlarms: false,
          ...(severity ? { severityList: [severity] } : {}),
          sortOrder: {
            key: { type: 'ALARM_FIELD', key: 'createdTime' },
            direction: 'DESC',
          },
        },
        alarmFields: [
          { type: 'ALARM_FIELD', key: 'status' },
          { type: 'ALARM_FIELD', key: 'startTs' },
        ],
        entityFields: [{ type: 'ENTITY_FIELD', key: 'name' }],
        keyFilters: [],
      },
    );
    const allowed = new Set(partition.ids);
    if (result.data.some((alarm) => !allowed.has(alarm.originator.id))) {
      throw new BadGatewayException('Alarm query returned an out-of-scope originator');
    }
    return result;
  }

  /** Query authorized originators in batches rather than one alarm request per entity. */
  async getAllScoped(
    session: AppSession | null | undefined,
    pagination?: PaginationQueryDto,
    severity?: TbAlarmSeverity,
    status?: TbAlarmStatus,
    entityType?: 'DEVICE' | 'ASSET',
  ): Promise<TbPageData<TbAlarm>> {
    if (!session) return { data: [], totalPages: 0, totalElements: 0, hasNext: false };
    const types = entityType ? [entityType] : (['DEVICE', 'ASSET'] as const);
    const broadStatuses: ('ACTIVE' | 'CLEARED')[] = status
      ? [status.startsWith('ACTIVE') ? 'ACTIVE' : 'CLEARED']
      : ['ACTIVE', 'CLEARED'];
    const partitions: AlarmPartition[] = [];
    for (const type of types) {
      const entities = await this.entitiesService.list(type, session);
      for (let start = 0; start < entities.data.length; start += 100) {
        const ids = entities.data.slice(start, start + 100).map((entity) => entity.id);
        for (const searchStatus of broadStatuses) partitions.push({ type, ids, searchStatus });
      }
    }
    if (partitions.length === 0) {
      return { data: [], totalPages: 0, totalElements: 0, hasNext: false };
    }

    // The current ThingsBoard Cloud accepts broad states, but returns 500 for
    // combined states. Preserve the existing four-state filter in the app.
    if (status || !pagination?.pageSize) {
      const all: TbAlarm[] = [];
      for (const part of partitions) {
        for (let page = 0; ; page++) {
          const result = await this.queryPartition(part, page, 200, severity);
          all.push(
            ...result.data.map(toAlarm).filter((alarm) => !status || alarm.status === status),
          );
          if (!result.hasNext) break;
        }
      }
      return applyClientSidePagination(all, pagination);
    }

    const pageSize = pagination.pageSize;
    const page = pagination.page ?? 0;
    const counts: number[] = [];
    for (let start = 0; start < partitions.length; start += 8) {
      const batch = partitions.slice(start, start + 8);
      const results = await Promise.all(
        batch.map((part) => this.queryPartition(part, 0, 1, severity)),
      );
      counts.push(...results.map((result) => result.totalElements));
    }
    const totalElements = counts.reduce((sum, count) => sum + count, 0);
    const totalPages = Math.ceil(totalElements / pageSize);
    const windowStart = page * pageSize;
    const windowEnd = Math.min(windowStart + pageSize, totalElements);
    const selected: TbAlarm[] = [];
    let partitionStart = 0;
    for (let index = 0; index < partitions.length && partitionStart < windowEnd; index++) {
      const partitionEnd = partitionStart + counts[index];
      const localStart = Math.max(windowStart, partitionStart) - partitionStart;
      const localEnd = Math.min(windowEnd, partitionEnd) - partitionStart;
      if (localStart < localEnd) {
        let offset = localStart;
        while (offset < localEnd) {
          const upstreamPage = Math.floor(offset / pageSize);
          const result = await this.queryPartition(
            partitions[index],
            upstreamPage,
            pageSize,
            severity,
          );
          const withinPage = offset % pageSize;
          const take = Math.min(localEnd - offset, pageSize - withinPage);
          selected.push(...result.data.slice(withinPage, withinPage + take).map(toAlarm));
          offset += take;
        }
      }
      partitionStart = partitionEnd;
    }
    return { data: selected, totalElements, totalPages, hasNext: page + 1 < totalPages };
  }
}
