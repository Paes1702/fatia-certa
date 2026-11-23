import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface SimplesBracket {
  revenueUpToBRL: number | null;
  effectiveRatePercent: number;
}

export interface FiscalConfig {
  _id: string;
  mei: { dasMonthlyBRL: number; annualRevenueLimitBRL: number };
  simples: { brackets: SimplesBracket[] };
  atualizadoEm: string;
}

export function useFiscalConfig() {
  return useQuery({
    queryKey: ['fiscalConfig'],
    queryFn: () => apiFetch<FiscalConfig>('/fiscal-config'),
  });
}

export function useUpdateFiscalConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<FiscalConfig>) =>
      apiFetch<FiscalConfig>('/fiscal-config', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fiscalConfig'] }),
  });
}
