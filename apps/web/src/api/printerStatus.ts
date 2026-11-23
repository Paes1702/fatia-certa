import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface PrinterStatus {
  connected: boolean;
  gcodeState?: string;
  percent?: number;
  remainingMinutes?: number;
  currentFileName?: string;
}

export function usePrinterStatus() {
  return useQuery({
    queryKey: ['printerStatus'],
    queryFn: () => apiFetch<PrinterStatus>('/printer/status'),
    refetchInterval: 5000,
  });
}
