import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface ReserveBalance {
  filamentBalanceBRL: number;
  maintenanceBalanceBRL: number;
}

export interface WithdrawInput {
  reserveType: 'filament' | 'maintenance';
  amountBRL: number;
  note: string;
}

export function useReserveBalance() {
  return useQuery({
    queryKey: ['reserveBalance'],
    queryFn: () => apiFetch<ReserveBalance>('/reserves/balance'),
  });
}

export function useWithdrawReserve() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: WithdrawInput) => apiFetch('/reserves/withdraw', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reserveBalance'] }),
  });
}
