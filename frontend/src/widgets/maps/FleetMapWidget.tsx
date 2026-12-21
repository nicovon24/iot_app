'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import L from 'leaflet';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import { apiClient } from '@/lib';

import { entityDetailsHref } from '@/components';
import { EntityMapMarker } from './EntityMapMarker';
import type { FleetEntityType, FleetSummaryItem, TelemetryLatest } from '@/types';
import { useFleetStatus, type EntityStatus } from './useFleetStatus';
import { MapAutoResize } from './MapAutoResize';
import { MapStyleToggle } from './MapStyleToggle';
import { MAP_TILE_CONFIG, type MapTileStyle } from '@/lib';
import { MapSkeleton } from '@/components';

/** What a marker wears before its status is known. Never alarmed, never offline. */
const UNKNOWN_STATUS: EntityStatus = { connectivity: 'unknown', severity: null, level: null };

const DEFAULT_CENTER: [number, number] = [20, 0];
const DEFAULT_ZOOM = 2;
const SINGLE_DEVICE_ZOOM = 13;

function computeInitialView(positions: Record<string, [number, number]>): {
  center: [number, number];
  zoom: number;
} {
  const coords = Object.values(positions);
  if (coords.length === 0) return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
  if (coords.length === 1) return { center: coords[0], zoom: SINGLE_DEVICE_ZOOM };

  const lats = coords.map((c) => c[0]);
  const lngs = coords.map((c) => c[1]);
  return {
    center: [
      (Math.min(...lats) + Math.max(...lats)) / 2,
      (Math.min(...lngs) + Math.max(...lngs)) / 2,
    ],
    zoom: 11,
  };
}

function FitToDevices({ positions }: { positions: Record<string, [number, number]> }) {
  const map = useMap();
  const fittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const coords = Object.values(positions);
    if (coords.length === 0) return;

    const key = Object.keys(positions).sort().join(',');
    if (fittedKeyRef.current === key) return;
    fittedKeyRef.current = key;

    if (coords.length === 1) {
      map.setView(coords[0], SINGLE_DEVICE_ZOOM, { animate: false });
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 15, animate: false });
    }
  }, [positions, map]);

  return null;
}

function FleetMarker({
  item,
  entityType,
  status,
  onPopupChange,
}: {
  item: FleetSummaryItem;
  entityType: FleetEntityType;
  status: EntityStatus;
  onPopupChange: (id: string | null) => void;
}) {
  const [opened, setOpened] = useState(false);
  const telemetryQuery = useQuery({
    queryKey: ['telemetry', 'latest', item.entity.id, undefined],
    queryFn: () =>
      apiClient.get<TelemetryLatest>(
        `/entities/${item.entity.id}/telemetry/latest?type=${entityType}`,
      ),
    enabled: opened,
  });
  if (!item.position) return null;
  const [lat, lng] = item.position;
  const telemetry = telemetryQuery.data ?? item.telemetry;
  const lastReportTs = Math.max(0, ...Object.values(telemetry).map((value) => value.ts));

  return (
    <EntityMapMarker
      lat={lat}
      lng={lng}
      name={item.entity.name}
      status={status}
      telemetry={telemetry}
      lastReportTs={lastReportTs || undefined}
      detailsHref={entityDetailsHref(item.entity.id, entityType)}
      onOpen={() => {
        setOpened(true);
        onPopupChange(item.entity.id);
      }}
      onClose={() => onPopupChange(null)}
    />
  );
}

export interface FleetMapWidgetProps {
  /** Tailwind height class for the map container. Defaults to /map's own fixed height. */
  heightClassName?: string;
  /** Which entity kind to plot. Defaults to devices — /map's existing behaviour. */
  entityType?: FleetEntityType;
  page?: number;
  /** Poll interval for the fleet page, so new data appears without reopening the map. */
  refetchInterval?: number;
  streetOnly?: boolean;
}

export function FleetMapWidget({
  heightClassName = 'h-[32rem]',
  entityType = 'DEVICE',
  page = 0,
  refetchInterval,
  streetOnly = false,
}: FleetMapWidgetProps = {}) {
  const [tileStyle, setTileStyle] = useState<MapTileStyle>('color');
  const [popupOpen, setPopupOpen] = useState<string | null>(null);
  const { items, positions, statusById, isLoading, isError, error } = useFleetStatus(
    entityType,
    page,
    refetchInterval,
  );

  if (isLoading) {
    return (
      <div
        className={`relative ${heightClassName} overflow-hidden rounded-xl border border-border`}
      >
        <MapSkeleton />
      </div>
    );
  }

  if (isError) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return (
      <div
        className={`flex ${heightClassName} items-center justify-center rounded-xl border border-border bg-surface-card`}
      >
        <p className="text-sm text-danger">Failed to load: {message}</p>
      </div>
    );
  }

  const tile = MAP_TILE_CONFIG[tileStyle];
  const initialView = computeInitialView(positions);

  return (
    <div
      className={`relative ${heightClassName} overflow-hidden rounded-xl border border-border shadow-sm`}
    >
      {!popupOpen && (
        <MapStyleToggle value={tileStyle} onChange={setTileStyle} streetOnly={streetOnly} />
      )}
      <MapContainer center={initialView.center} zoom={initialView.zoom} className="h-full w-full">
        <TileLayer attribution={tile.attribution} url={tile.url} />
        <MapAutoResize />
        <FitToDevices positions={positions} />
        <MarkerClusterGroup chunkedLoading>
          {items.map((item) => (
            <FleetMarker
              key={item.entity.id}
              item={item}
              entityType={entityType}
              status={statusById.get(item.entity.id) ?? UNKNOWN_STATUS}
              onPopupChange={setPopupOpen}
            />
          ))}
        </MarkerClusterGroup>
      </MapContainer>
    </div>
  );
}
