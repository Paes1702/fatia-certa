import { roundCurrency } from './money';

/**
 * Se failureRatePercent% das impressões falham, cada peça bem-sucedida
 * precisa absorver 1/(1-failureRatePercent) do custo base para que o
 * conjunto se pague.
 */
export function calculateFailureSurcharge(baseCostBRL: number, failureRatePercent: number): number {
  if (failureRatePercent < 0 || failureRatePercent >= 1) {
    throw new Error('failureRatePercent must be in [0, 1)');
  }
  const inflated = baseCostBRL / (1 - failureRatePercent);
  return roundCurrency(inflated - baseCostBRL);
}
