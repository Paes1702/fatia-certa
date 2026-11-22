import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface FilamentType {
  _id: string;
  name: string;
  material: string;
  brand: string;
  color: string;
  replacementPricePerKg: number;
}

export function useFilamentTypes() {
  return useQuery({
    queryKey: ['filamentTypes'],
    queryFn: () => apiFetch<FilamentType[]>('/filament-types'),
  });
}

export function useCreateFilamentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<FilamentType>) =>
      apiFetch<FilamentType>('/filament-types', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentTypes'] }),
  });
}

export function useUpdateFilamentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<FilamentType> }) =>
      apiFetch<FilamentType>(`/filament-types/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentTypes'] }),
  });
}

export function useDeleteFilamentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/filament-types/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filamentTypes'] }),
  });
}
