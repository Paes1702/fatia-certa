import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { FilamentUsageRow } from '../components/ResourceCrudPage/types';

export interface PrintableModel {
  _id: string;
  name: string;
  sourceUrl?: string;
  filamentUsages: FilamentUsageRow[];
  printTimeMinutes: number;
  postProcessingMinutes: number;
  category?: string;
}

export function usePrintableModels() {
  return useQuery({
    queryKey: ['printableModels'],
    queryFn: () => apiFetch<PrintableModel[]>('/printable-models'),
  });
}

export function useCreatePrintableModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PrintableModel>) =>
      apiFetch<PrintableModel>('/printable-models', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printableModels'] }),
  });
}

export function useUpdatePrintableModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<PrintableModel> }) =>
      apiFetch<PrintableModel>(`/printable-models/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printableModels'] }),
  });
}

export function useDeletePrintableModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/printable-models/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printableModels'] }),
  });
}
