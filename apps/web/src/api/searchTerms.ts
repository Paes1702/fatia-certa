import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface SearchTerm {
  _id: string;
  term: string;
}

export function useSearchTerms() {
  return useQuery({
    queryKey: ['searchTerms'],
    queryFn: () => apiFetch<SearchTerm[]>('/search-terms'),
  });
}

export function useCreateSearchTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (term: string) => apiFetch<SearchTerm>('/search-terms', { method: 'POST', body: JSON.stringify({ term }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['searchTerms'] }),
  });
}

export function useDeleteSearchTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/search-terms/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['searchTerms'] }),
  });
}
