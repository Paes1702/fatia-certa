export type SourceName = 'mercadoLivre' | 'etsy' | 'thingiverse' | 'makerWorld' | 'printables';

export interface RawListing {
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
}

export interface ListingForScoring extends RawListing {
  /** Pré-calculada pelo orquestrador via marginEstimateService; null/undefined se não calculável. */
  marginEstimateBRL?: number | null;
}

export interface ScoreComponents {
  demand: number | null;
  throughput: number | null;
  volumeFit: number | null;
  margin: number | null;
}

export interface ScoredListing extends ListingForScoring {
  scoreComponents: ScoreComponents;
  compositeScore: number | null;
  isPartialScore: boolean;
}

export interface SourceAdapter {
  name: SourceName;
  isConfigured(): Promise<boolean>;
  search(term: string): Promise<RawListing[]>;
}
