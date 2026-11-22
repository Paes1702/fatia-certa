import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface PricingQuoteInput {
  modelId: string;
  channelId: string;
  desiredProfitBRL: number;
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
  estimatedSalesPerMonth: number;
}

export interface CostBreakdown {
  filamentCostPaidBRL: number;
  filamentCostReplacementBRL: number;
  energyCostBRL: number;
  wearCostBRL: number;
  depreciationCostBRL: number;
  laborCostBRL: number;
  packagingCostBRL: number;
  failureSurchargeBRL: number;
  totalCostReplacementBRL: number;
  totalCostPaidBRL: number;
}

export interface FiscalRegimeResult {
  priceBRL: number;
  netReceivedBRL: number;
}

export interface FiscalCompareResult {
  pf: FiscalRegimeResult;
  mei: FiscalRegimeResult & { dasAllocatedPerSaleBRL: number; overAnnualLimit: boolean };
  simples: FiscalRegimeResult & { effectiveRatePercent: number };
}

export interface PricingQuoteResult {
  costBreakdown: CostBreakdown;
  fiscalCompare: FiscalCompareResult;
}

export function usePricingQuote(input: PricingQuoteInput | null) {
  return useQuery({
    queryKey: ['pricingQuote', input],
    queryFn: () =>
      apiFetch<PricingQuoteResult>('/pricing/quote', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    enabled: input !== null,
    placeholderData: (previousData) => previousData,
  });
}
