import { FiscalConfig, ChannelFees } from './types';
import { solvePrice, PriceSolverResult } from './priceSolver';
import { roundCurrency } from './money';

export interface FiscalCompareInput {
  totalCostReplacementBRL: number;
  desiredProfitBRL: number;
  channel: ChannelFees;
  fiscalConfig: FiscalConfig;
  estimatedSalesPerMonth: number;
  trailing12MonthRevenueBRL: number;
}

export interface FiscalCompareResult {
  pf: PriceSolverResult;
  mei: PriceSolverResult & { dasAllocatedPerSaleBRL: number; overAnnualLimit: boolean };
  simples: PriceSolverResult & { effectiveRatePercent: number };
}

export function resolveSimplesBracket(config: FiscalConfig, trailing12MonthRevenueBRL: number): number {
  const bracket = config.simples.brackets.find((b) => trailing12MonthRevenueBRL <= b.revenueUpToBRL);
  if (!bracket) {
    throw new Error(
      'No Simples bracket matches the given trailing revenue — check fiscalConfig.simples.brackets covers up to Infinity'
    );
  }
  return bracket.effectiveRatePercent;
}

export function compareFiscalRegimes(input: FiscalCompareInput): FiscalCompareResult {
  if (input.estimatedSalesPerMonth <= 0) {
    throw new Error('estimatedSalesPerMonth must be > 0 to allocate the MEI DAS per sale');
  }

  const pf = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'pf',
  });

  const dasAllocatedPerSaleBRL = roundCurrency(input.fiscalConfig.mei.dasMonthlyBRL / input.estimatedSalesPerMonth);
  const meiResult = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'mei',
    meiFixedCostPerSaleBRL: dasAllocatedPerSaleBRL,
  });
  const overAnnualLimit = input.trailing12MonthRevenueBRL > input.fiscalConfig.mei.annualRevenueLimitBRL;

  const effectiveRatePercent = resolveSimplesBracket(input.fiscalConfig, input.trailing12MonthRevenueBRL);
  const simplesResult = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'simples',
    simplesTaxPercent: effectiveRatePercent,
  });

  return {
    pf,
    mei: { ...meiResult, dasAllocatedPerSaleBRL, overAnnualLimit },
    simples: { ...simplesResult, effectiveRatePercent },
  };
}
