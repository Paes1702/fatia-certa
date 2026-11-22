import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface MaintenanceItem {
  _id: string;
  name: string;
  category: 'printer' | 'ams';
  replacementCostBRL: number;
  lifespanHours: number;
}

export function useMaintenanceItems() {
  return useQuery({
    queryKey: ['maintenanceItems'],
    queryFn: () => apiFetch<MaintenanceItem[]>('/maintenance-items'),
  });
}

export function useCreateMaintenanceItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<MaintenanceItem>) =>
      apiFetch<MaintenanceItem>('/maintenance-items', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenanceItems'] }),
  });
}

export function useUpdateMaintenanceItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<MaintenanceItem> }) =>
      apiFetch<MaintenanceItem>(`/maintenance-items/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenanceItems'] }),
  });
}

export function useDeleteMaintenanceItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/maintenance-items/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenanceItems'] }),
  });
}
