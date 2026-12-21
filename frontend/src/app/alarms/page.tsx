'use client';

import { useState } from 'react';
import { Select } from '@/components';
import { useGlobalAlarms } from '@/hooks';
import { AlarmsListWidget } from '@/widgets';
import { PageHeader, StatusPill } from '@/components';
import type { AlarmSeverity, AlarmStatus } from '@/types';

const SEVERITIES: AlarmSeverity[] = ['CRITICAL', 'MAJOR', 'MINOR', 'WARNING', 'INDETERMINATE'];
const STATUSES: AlarmStatus[] = ['ACTIVE_UNACK', 'ACTIVE_ACK', 'CLEARED_UNACK', 'CLEARED_ACK'];

/** Sentinel value for "no filter" — the shared Select always needs a real string, same pattern
 * as /users' ALL_CLIENTS and DatasourcePicker's scope options. */
const ALL = '__all__';

export default function AlarmsPage() {
  const [severity, setSeverity] = useState<AlarmSeverity | undefined>(undefined);
  const [status, setStatus] = useState<AlarmStatus | undefined>(undefined);
  const [page, setPage] = useState(0);

  const alarmsQuery = useGlobalAlarms({ severity, status, page, pageSize: 50 });
  const alarmCount = alarmsQuery.data?.totalElements ?? 0;

  return (
    <div className="flex h-full w-full flex-col">
      <PageHeader
        title="Alarms"
        description="Every alarm raised across the fleet. Filter by severity or status to narrow the list."
        actions={
          alarmCount > 0 ? (
            <StatusPill label={`${alarmCount} ${alarmCount === 1 ? 'alarm' : 'alarms'}`} />
          ) : (
            <StatusPill label={severity || status ? '0 matches' : 'All clear'} muted />
          )
        }
      />

      <div className="rule-2 mt-[30px] flex shrink-0 flex-wrap gap-4 pt-5">
        <div className="w-full sm:w-56">
          <Select
            label="Severity"
            value={severity ?? ALL}
            onChange={(v) => {
              setSeverity(v === ALL ? undefined : (v as AlarmSeverity));
              setPage(0);
            }}
            options={[
              { value: ALL, label: 'All severities' },
              ...SEVERITIES.map((s) => ({ value: s, label: s })),
            ]}
          />
        </div>

        <div className="w-full sm:w-56">
          <Select
            label="Status"
            value={status ?? ALL}
            onChange={(v) => {
              setStatus(v === ALL ? undefined : (v as AlarmStatus));
              setPage(0);
            }}
            options={[
              { value: ALL, label: 'All statuses' },
              ...STATUSES.map((s) => ({ value: s, label: s })),
            ]}
          />
        </div>
      </div>

      <div className="mt-4 min-h-0 flex-1">
        <AlarmsListWidget
          alarms={alarmsQuery.data?.data}
          isLoading={alarmsQuery.isLoading}
          isError={alarmsQuery.isError}
          error={alarmsQuery.error}
          emptyLabel="No alarms match the current filters"
        />
      </div>
      <div
        className="flex shrink-0 items-center justify-end gap-3 border-t border-border py-3 text-xs"
        aria-label="Alarm pagination"
      >
        <button
          type="button"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
          className="t-action disabled:opacity-40"
          aria-label="Previous alarm page"
        >
          Previous
        </button>
        <span>
          Page {page + 1} of {Math.max(1, alarmsQuery.data?.totalPages ?? 1)}
        </span>
        <button
          type="button"
          disabled={!alarmsQuery.data?.hasNext}
          onClick={() => setPage(page + 1)}
          className="t-action disabled:opacity-40"
          aria-label="Next alarm page"
        >
          Next
        </button>
      </div>
    </div>
  );
}
