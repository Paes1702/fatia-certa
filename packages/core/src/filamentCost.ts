import { FilamentUsage, FilamentTypeCostInfo } from './types';
import { roundCurrency } from './money';

export interface FilamentCostResult {
  paidCostBRL: number;
  replacementCostBRL: number;
}

export function calculateFilamentCost(
  usages: FilamentUsage[],
  typesById: Map<string, FilamentTypeCostInfo>
): FilamentCostResult {
  let paidCostBRL = 0;
  let replacementCostBRL = 0;

  for (const usage of usages) {
    const type = typesById.get(usage.filamentTypeId);
    if (!type) {
      throw new Error(`Unknown filamentTypeId: ${usage.filamentTypeId}`);
    }
    const kg = usage.grams / 1000;
    paidCostBRL += kg * type.weightedAvgPricePaidPerKg;
    replacementCostBRL += kg * type.replacementPricePerKg;
  }

  return {
    paidCostBRL: roundCurrency(paidCostBRL),
    replacementCostBRL: roundCurrency(replacementCostBRL),
  };
}
