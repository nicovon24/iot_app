import { useQuery } from '@tanstack/react-query';
import { apiClient, getSessionToken } from '@/lib';
import type { FleetEntityType, FleetSummaryPage } from '@/types';

export function useFleetSummary(type: FleetEntityType, page = 0, refetchInterval?: number) {
  return useQuery({
    queryKey: ['fleet-summary', getSessionToken(), type, page],
    queryFn: () =>
      apiClient.get<FleetSummaryPage>(`/fleet/summary?type=${type}&page=${page}&pageSize=100`),
    refetchInterval,
  });
}
