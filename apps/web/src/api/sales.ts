import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface Sale {
  _id: string;
  modelId: string;
  channelId: string;
  quantity: number;
  priceBRL: number;
  saleDate: string;
  fiscalRegimeAtSale: 'pf' | 'mei' | 'simples';
}

export interface CreateSaleInput {
  modelId: string;
  channelId: string;
  quantity: number;
  fiscalRegime: 'pf' | 'mei' | 'simples';
  desiredProfitBRL: number;
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
  estimatedSalesPerMonth: number;
}

export function useSales() {
  return useQuery({
    queryKey: ['sales'],
    queryFn: () => apiFetch<Sale[]>('/sales'),
  });
}

export function useCreateSale() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateSaleInput) =>
      apiFetch<Sale>('/sales', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['reserveBalance'] });
    },
  });
}
