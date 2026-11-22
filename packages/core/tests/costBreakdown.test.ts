import { calculateCostBreakdown, CostBreakdownInput } from '../src/costBreakdown';
import { FilamentTypeCostInfo } from '../src/types';

describe('calculateCostBreakdown', () => {
  it('combina todos os componentes de custo', () => {
    const typesById = new Map<string, FilamentTypeCostInfo>([
      ['t1', { replacementPricePerKg: 120, weightedAvgPricePaidPerKg: 100 }],
    ]);

    const input: CostBreakdownInput = {
      filamentUsages: [{ filamentTypeId: 't1', grams: 50 }],
      filamentTypesById: typesById,
      printTimeMinutes: 120,
      postProcessingMinutes: 30,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      failureRatePercent: 0.1,
      energyConfig: {
        tariffPerKwhBRL: 0.8,
        currentFlag: 'verde',
        flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
        printerAveragePowerW: 150,
      },
      maintenanceItems: [
        { name: 'Bico', replacementCostBRL: 60, lifespanHours: 250 },
        { name: 'PTFE', replacementCostBRL: 40, lifespanHours: 500 },
      ],
      printerAssets: [{ name: 'A1+AMS', purchasePriceBRL: 4000, lifespanHours: 4000 }],
    };

    const result = calculateCostBreakdown(input);

    expect(result.filamentCostPaidBRL).toBe(5);
    expect(result.filamentCostReplacementBRL).toBe(6);
    expect(result.energyCostBRL).toBe(0.24);
    expect(result.wearCostBRL).toBe(0.64);
    expect(result.depreciationCostBRL).toBe(2);
    expect(result.laborCostBRL).toBe(10);
    expect(result.packagingCostBRL).toBe(2);
    expect(result.failureSurchargeBRL).toBe(2.32);
    expect(result.totalCostReplacementBRL).toBe(23.2);
    expect(result.totalCostPaidBRL).toBe(22.2);
  });
});
