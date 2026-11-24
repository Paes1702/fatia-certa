import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { SourceName } from './discoveredModels';

export interface SourceProgress {
  status: 'pending' | 'searching' | 'done' | 'unconfigured' | 'unavailable' | 'blocked';
  resultCount?: number;
}

export interface DiscoveryProgress {
  running: boolean;
  sources: Record<SourceName, SourceProgress>;
}

export function useDiscoveryStatus(options: { pollWhileRunning: boolean }) {
  return useQuery({
    queryKey: ['discoveryStatus'],
    queryFn: () => apiFetch<DiscoveryProgress>('/discovery/status'),
    refetchInterval: options.pollWhileRunning ? 2000 : false,
  });
}

export function useTriggerDiscoverySearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ started: boolean }>('/discovery/search', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['discoveryStatus'] });
      queryClient.invalidateQueries({ queryKey: ['discoveredModels'] });
    },
  });
}
