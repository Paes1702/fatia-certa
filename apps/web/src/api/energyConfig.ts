import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export type TariffFlag = 'verde' | 'amarela' | 'vermelha1' | 'vermelha2';

export interface EnergyConfig {
  _id: string;
  tariffPerKwhBRL: number;
  currentFlag: TariffFlag;
  flagSurchargePer100KwhBRL: Record<TariffFlag, number>;
  printerAveragePowerW: number;
}

export function useEnergyConfig() {
  return useQuery({
    queryKey: ['energyConfig'],
    queryFn: () => apiFetch<EnergyConfig>('/energy-config'),
  });
}

export function useUpdateEnergyConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<EnergyConfig>) =>
      apiFetch<EnergyConfig>('/energy-config', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['energyConfig'] }),
  });
}
