import { calculateFilamentCost } from '../src/filamentCost';
import { FilamentTypeCostInfo } from '../src/types';

describe('calculateFilamentCost', () => {
  const typesById = new Map<string, FilamentTypeCostInfo>([
    ['t1', { replacementPricePerKg: 120, weightedAvgPricePaidPerKg: 100 }],
    ['t2', { replacementPricePerKg: 150, weightedAvgPricePaidPerKg: 150 }],
  ]);

  it('calcula custo pago e de reposição separadamente', () => {
    const result = calculateFilamentCost(
      [
        { filamentTypeId: 't1', grams: 50 },
        { filamentTypeId: 't2', grams: 20 },
      ],
      typesById
    );
    expect(result.paidCostBRL).toBe(8);
    expect(result.replacementCostBRL).toBe(9);
  });

  it('lança erro para filamentTypeId desconhecido', () => {
    expect(() =>
      calculateFilamentCost([{ filamentTypeId: 'ghost', grams: 10 }], typesById)
    ).toThrow('Unknown filamentTypeId: ghost');
  });
});
