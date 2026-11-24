import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface SourceCredentials {
  _id: string;
  mercadoLivre?: {
    clientId?: string;
    clientSecret?: string;
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: string;
  };
  etsy?: { apiKey?: string };
  thingiverse?: { apiToken?: string };
  defaultFilamentTypeId?: string;
}

export function useSourceCredentials() {
  return useQuery({
    queryKey: ['sourceCredentials'],
    queryFn: () => apiFetch<SourceCredentials>('/source-credentials'),
  });
}

export function useUpdateSourceCredentials() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<SourceCredentials>) =>
      apiFetch<SourceCredentials>('/source-credentials', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sourceCredentials'] }),
  });
}
