import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface AmsTraySlot {
  slotIndex: number;
  filamentTypeId: string | null;
}

export interface PrinterAsset {
  _id: string;
  name: string;
  purchasePriceBRL: number;
  lifespanHours: number;
  ipAddress?: string;
  accessCode?: string;
  serialNumber?: string;
  mqttEnabled?: boolean;
  amsTraySlots?: AmsTraySlot[];
}

export function usePrinterAssets() {
  return useQuery({
    queryKey: ['printerAssets'],
    queryFn: () => apiFetch<PrinterAsset[]>('/printer-assets'),
  });
}

export function useCreatePrinterAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PrinterAsset>) =>
      apiFetch<PrinterAsset>('/printer-assets', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printerAssets'] }),
  });
}

export function useUpdatePrinterAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<PrinterAsset> }) =>
      apiFetch<PrinterAsset>(`/printer-assets/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printerAssets'] }),
  });
}

export function useDeletePrinterAsset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/printer-assets/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['printerAssets'] }),
  });
}
