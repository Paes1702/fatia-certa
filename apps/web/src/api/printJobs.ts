import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { FilamentUsageRow } from '../components/ResourceCrudPage/types';

export interface InferredFilamentUsage {
  filamentTypeId: string | null;
  grams: number;
  materialGuess?: string;
  colorGuess?: string;
}

export interface PrintJob {
  _id: string;
  modelId?: string;
  source: 'manual' | 'upload' | 'mqtt';
  status: 'pending_review' | 'confirmed';
  actualPrintTimeMinutes: number;
  actualFilamentUsages: FilamentUsageRow[];
  inferredFilamentUsages: InferredFilamentUsage[];
  inferenceUncertain: boolean;
  sourceFileName?: string;
  success: boolean;
  failureReason?: string;
  date: string;
}

function invalidatePrintJobs(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['printJobs'] });
}

export function usePendingPrintJobs() {
  return useQuery({
    queryKey: ['printJobs', 'pending_review'],
    queryFn: () => apiFetch<PrintJob[]>('/print-jobs?status=pending_review'),
  });
}

export function useConfirmedPrintJobs() {
  return useQuery({
    queryKey: ['printJobs', 'confirmed'],
    queryFn: () => apiFetch<PrintJob[]>('/print-jobs?status=confirmed'),
  });
}

export function useImportPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiFetch<PrintJob>('/print-jobs/import', { method: 'POST', body: formData });
    },
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export interface ConfirmPrintJobInput {
  id: string;
  modelId: string;
  actualFilamentUsages?: FilamentUsageRow[];
  actualPrintTimeMinutes?: number;
  success?: boolean;
  failureReason?: string;
}

export function useConfirmPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: ConfirmPrintJobInput) =>
      apiFetch<PrintJob>(`/print-jobs/${id}/confirm`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export function useDiscardPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/print-jobs/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export function useCreatePrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PrintJob>) =>
      apiFetch<PrintJob>('/print-jobs', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}
