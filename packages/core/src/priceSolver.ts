import { ChannelFees, FiscalRegime } from './types';
import { roundCurrency } from './money';

export interface PriceSolverInput {
  totalCostReplacementBRL: number;
  desiredProfitBRL: number;
  channel: ChannelFees;
  fiscalRegime: FiscalRegime;
  /** Só usado quando fiscalRegime === 'mei': DAS mensal ÷ vendas estimadas/mês. */
  meiFixedCostPerSaleBRL?: number;
  /** Só usado quando fiscalRegime === 'simples': alíquota efetiva, 0-1. */
  simplesTaxPercent?: number;
}

export interface PriceSolverResult {
  priceBRL: number;
  netReceivedBRL: number;
}

export function solvePrice(input: PriceSolverInput): PriceSolverResult {
  const fiscalFixedCost = input.fiscalRegime === 'mei' ? (input.meiFixedCostPerSaleBRL ?? 0) : 0;
  const taxPercent = input.fiscalRegime === 'simples' ? (input.simplesTaxPercent ?? 0) : 0;

  const target = input.totalCostReplacementBRL + fiscalFixedCost + input.desiredProfitBRL;
  const percentDeductions = input.channel.feePercent + input.channel.paymentFeePercent + taxPercent;

  if (percentDeductions >= 1) {
    throw new Error('Combined channel/payment/tax percentages must be below 100%');
  }

  const priceBRL = roundCurrency((target + input.channel.fixedFeeBRL) / (1 - percentDeductions));
  const netReceivedBRL = roundCurrency(priceBRL - input.channel.fixedFeeBRL - priceBRL * percentDeductions);

  return { priceBRL, netReceivedBRL };
}
