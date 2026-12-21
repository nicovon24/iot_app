'use client';

import { useFleetSummary } from '@/hooks';
import { alarmLevel, LEVEL_COLORS, type AlarmLevel } from '@/lib';
import type { AlarmSeverity, EntityRef, FleetEntityType, FleetSummaryItem } from '@/types';

export interface EntityStatus {
  connectivity: 'online' | 'offline' | 'unknown';
  severity: AlarmSeverity | null;
  level: AlarmLevel | null;
}

export interface FleetStatus {
  entities: EntityRef[];
  items: FleetSummaryItem[];
  positions: Record<string, [number, number]>;
  statusById: Map<string, EntityStatus>;
  plotted: EntityRef[];
  alarmedIds: string[];
  totalElements: number;
  totalPages: number;
  page: number;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
}

export function statusColor(status: EntityStatus | undefined): string {
  return status?.level ? LEVEL_COLORS[status.level] : 'var(--color-accent)';
}

/** All map surfaces read one bounded, customer-scoped query per page. */
export function useFleetStatus(
  scope: FleetEntityType,
  page = 0,
  refetchInterval?: number,
): FleetStatus {
  const query = useFleetSummary(scope, page, refetchInterval);
  const items = query.data?.data ?? [];
  const entities = items.map((item) => item.entity);
  const positions: Record<string, [number, number]> = {};
  const statusById = new Map<string, EntityStatus>();
  const plotted: EntityRef[] = [];
  const alarmedIds: string[] = [];

  for (const item of items) {
    if (item.position) {
      positions[item.entity.id] = item.position;
      plotted.push(item.entity);
    }
    const level = item.severity ? alarmLevel(item.severity) : null;
    statusById.set(item.entity.id, {
      connectivity: item.connectivity,
      severity: item.severity,
      level,
    });
    if (level) alarmedIds.push(item.entity.id);
  }

  return {
    entities,
    items,
    positions,
    statusById,
    plotted,
    alarmedIds,
    totalElements: query.data?.totalElements ?? 0,
    totalPages: query.data?.totalPages ?? 0,
    page,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
  };
}
