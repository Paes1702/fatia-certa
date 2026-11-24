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

/**
 * A fonte respondeu com uma tela de bloqueio (login forçado, captcha, página de erro falsa) em vez
 * de resultados. Diferente de uma falha transitória: o orquestrador para de consultar a fonte.
 */
export class SourceBlockedError extends Error {
  readonly source: SourceName;

  constructor(source: SourceName, reason: string) {
    super(`${source} bloqueou a busca: ${reason}`);
    this.name = 'SourceBlockedError';
    this.source = source;
  }
}

export interface SourceAdapter {
  name: SourceName;
  isConfigured(): Promise<boolean>;
  search(term: string): Promise<RawListing[]>;
  /** Chamado pelo orquestrador antes do primeiro termo da varredura (ex.: abrir um navegador). */
  startSession?(): Promise<void>;
  /** Chamado sempre ao fim da varredura da fonte, mesmo após erro. Deve ser idempotente. */
  endSession?(): Promise<void>;
  /** Pausa antes de cada busca não-cacheada; sem isso o orquestrador usa o padrão global. */
  delayBeforeSearchMs?(): number;
}
