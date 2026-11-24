import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export type SourceName = 'mercadoLivre' | 'etsy' | 'thingiverse' | 'makerWorld' | 'printables';

export interface ScoreComponents {
  demand: number | null;
  throughput: number | null;
  volumeFit: number | null;
  margin: number | null;
}

export interface DiscoveredModel {
  _id: string;
  source: SourceName;
  searchTerm: string;
  sourceUrl: string;
  title: string;
  imageUrl?: string;
  observedPrice?: number;
  observedPriceCurrency?: 'BRL' | 'USD';
  demandSignalRaw?: number;
  printTimeMinutes?: number;
  weightGramsEstimate?: number;
  fitsA1Volume?: boolean | null;
  scoreComponents: ScoreComponents;
  compositeScore: number | null;
  marginEstimateBRL?: number | null;
  isPartialScore: boolean;
  discoveredAt: string;
}

export interface DiscoveredModelFilters {
  source?: SourceName;
  searchTerm?: string;
}

export function useDiscoveredModels(filters: DiscoveredModelFilters = {}) {
  const params = new URLSearchParams();
  if (filters.source) params.set('source', filters.source);
  if (filters.searchTerm) params.set('searchTerm', filters.searchTerm);
  const query = params.toString();

  return useQuery({
    queryKey: ['discoveredModels', filters],
    queryFn: () => apiFetch<DiscoveredModel[]>(`/discovered-models${query ? `?${query}` : ''}`),
  });
}
