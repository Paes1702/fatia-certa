import { SourceName } from './types';

export interface SourceProgress {
  status: 'pending' | 'searching' | 'done' | 'unconfigured' | 'unavailable' | 'blocked';
  resultCount?: number;
}

export interface DiscoveryProgress {
  running: boolean;
  sources: Record<SourceName, SourceProgress>;
}

const ALL_SOURCES: SourceName[] = ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'];

function freshSources(): Record<SourceName, SourceProgress> {
  return Object.fromEntries(ALL_SOURCES.map((source) => [source, { status: 'pending' as const }])) as Record<
    SourceName,
    SourceProgress
  >;
}

let current: DiscoveryProgress = { running: false, sources: freshSources() };

export function getDiscoveryProgress(): DiscoveryProgress {
  return current;
}

export function setDiscoveryProgress(progress: DiscoveryProgress): void {
  current = progress;
}

export function updateSourceProgress(source: SourceName, update: SourceProgress): void {
  current = { ...current, sources: { ...current.sources, [source]: update } };
}

export function resetDiscoveryProgress(): void {
  current = { running: true, sources: freshSources() };
}
