'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { PageHeader, StatusPill } from '@/components';
import { useCurrentUser, useFleetSummary } from '@/hooks';
import type { FleetEntityType } from '@/types';

// Leaflet touches `window` at module scope, so none of these may load during SSR.
const FleetMapWidget = dynamic(() => import('@/widgets/maps').then((m) => m.FleetMapWidget), {
  ssr: false,
});
const MapDock = dynamic(() => import('@/widgets/maps').then((m) => m.MapDock), { ssr: false });
const MapStatusOverlay = dynamic(() => import('@/widgets/maps').then((m) => m.MapStatusOverlay), {
  ssr: false,
});

/**
 * Board 2a — "Instrumento".
 *
 * The map is the content here rather than a widget on a page, so it bleeds to the gutters and
 * the entity dock rides alongside it instead of below. The dock is hidden under xl: at 392px
 * it would leave the map itself unusable on a laptop, and everything in it is reachable from
 * the markers' own popups.
 *
 * Scope lives here rather than in the dock because three things answer to it — the markers on
 * the canvas, the list beside them and the counts over the corner — and a toggle that moved
 * only one of them was the bug the dock shipped with.
 */
export default function MapPage() {
  const [scope, setScope] = useState<FleetEntityType>('DEVICE');
  const [page, setPage] = useState(0);
  const { data: currentUser } = useCurrentUser();
  const summary = useFleetSummary(scope, page);

  const changeScope = (next: FleetEntityType) => {
    setScope(next);
    setPage(0);
  };

  return (
    <div className="flex h-full w-full flex-col">
      <PageHeader
        title="Maps"
        description="Devices and assets by position, shown in pages of 100."
        actions={
          <div className="hidden items-center gap-3 xl:flex">
            <div
              className="flex items-center gap-2 text-xs text-muted"
              aria-label="Fleet pagination"
            >
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
                className="t-action disabled:opacity-40"
                aria-label="Previous fleet page"
              >
                Previous
              </button>
              <span>
                Page {page + 1} of {Math.max(1, summary.data?.totalPages ?? 1)}
              </span>
              <button
                type="button"
                disabled={!summary.data?.hasNext}
                onClick={() => setPage(page + 1)}
                className="t-action disabled:opacity-40"
                aria-label="Next fleet page"
              >
                Next
              </button>
            </div>
            <StatusPill
              label={
                currentUser?.email === 'demo@iotarg.app' ? 'Fleet · simulated' : 'Fleet · live'
              }
            />
          </div>
        }
      />

      <div className="mt-4 flex items-center justify-between gap-3 border-y border-border py-3 text-xs xl:hidden">
        <div className="flex gap-3" aria-label="Fleet entity type">
          <button
            type="button"
            onClick={() => changeScope('DEVICE')}
            className={scope === 'DEVICE' ? 't-action !text-accent' : 't-action'}
          >
            Devices
          </button>
          <button
            type="button"
            onClick={() => changeScope('ASSET')}
            className={scope === 'ASSET' ? 't-action !text-accent' : 't-action'}
          >
            Assets
          </button>
        </div>
        <div className="flex items-center gap-2" aria-label="Fleet pagination">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            className="t-action disabled:opacity-40"
            aria-label="Previous fleet page"
          >
            Previous
          </button>
          <span>
            {page + 1}/{Math.max(1, summary.data?.totalPages ?? 1)}
          </span>
          <button
            type="button"
            disabled={!summary.data?.hasNext}
            onClick={() => setPage(page + 1)}
            className="t-action disabled:opacity-40"
            aria-label="Next fleet page"
          >
            Next
          </button>
        </div>
      </div>

      <div className="rule-2 -mx-10 mt-[30px] flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <FleetMapWidget entityType={scope} page={page} heightClassName="h-full" />
          <MapStatusOverlay scope={scope} page={page} />
        </div>
        <div className="hidden xl:flex">
          <MapDock scope={scope} onScopeChange={changeScope} page={page} onPageChange={setPage} />
        </div>
      </div>
    </div>
  );
}
