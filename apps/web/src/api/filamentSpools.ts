import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface FilamentSpool {
  _id: string;
  filamentTypeId: string;
  weightBoughtG: number;
  priceBoughtBRL: number;
  purchaseDate: string;
  remainingG: number;
}

export function useFilamentSpools() {
  return useQuery({
    queryKey: ['filamentSpools'],
    queryFn: () => apiFetch<FilamentSpool[]>('/filament-spools'),
  });
}

export function useCreateFilamentSpool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<FilamentSpool>) =>
      apiFetch<FilamentSpool>('/filament-spools', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentSpools'] }),
  });
}

export function useUpdateFilamentSpool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<FilamentSpool> }) =>
      apiFetch<FilamentSpool>(`/filament-spools/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentSpools'] }),
  });
}

export function useDeleteFilamentSpool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/filament-spools/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentSpools'] }),
  });
}
