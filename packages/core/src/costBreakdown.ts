import { FilamentUsage, FilamentTypeCostInfo, EnergyConfig, MaintenanceItem, PrinterAsset } from './types';
import { calculateFilamentCost } from './filamentCost';
import { calculateEnergyCost } from './energyCost';
import { calculateWearCost } from './wearCost';
import { calculateDepreciationCost } from './depreciationCost';
import { calculateFailureSurcharge } from './failureSurcharge';
import { roundCurrency } from './money';

export interface CostBreakdownInput {
  filamentUsages: FilamentUsage[];
  filamentTypesById: Map<string, FilamentTypeCostInfo>;
  printTimeMinutes: number;
  postProcessingMinutes: number;
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
  failureRatePercent: number;
  energyConfig: EnergyConfig;
  maintenanceItems: MaintenanceItem[];
  printerAssets: PrinterAsset[];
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

export function calculateCostBreakdown(input: CostBreakdownInput): CostBreakdown {
  const filament = calculateFilamentCost(input.filamentUsages, input.filamentTypesById);
  const energyCostBRL = calculateEnergyCost(input.printTimeMinutes, input.energyConfig);
  const wearCostBRL = calculateWearCost(input.printTimeMinutes, input.maintenanceItems);
  const depreciationCostBRL = calculateDepreciationCost(input.printTimeMinutes, input.printerAssets);
  const laborCostBRL = roundCurrency((input.postProcessingMinutes / 60) * input.laborCostPerHourBRL);

  const baseReplacementCost = roundCurrency(
    filament.replacementCostBRL +
      energyCostBRL +
      wearCostBRL +
      depreciationCostBRL +
      laborCostBRL +
      input.packagingCostBRL
  );
  const failureSurchargeBRL = calculateFailureSurcharge(baseReplacementCost, input.failureRatePercent);
  const totalCostReplacementBRL = roundCurrency(baseReplacementCost + failureSurchargeBRL);
  const totalCostPaidBRL = roundCurrency(
    filament.paidCostBRL +
      energyCostBRL +
      wearCostBRL +
      depreciationCostBRL +
      laborCostBRL +
      input.packagingCostBRL +
      failureSurchargeBRL
  );

  return {
    filamentCostPaidBRL: filament.paidCostBRL,
    filamentCostReplacementBRL: filament.replacementCostBRL,
    energyCostBRL,
    wearCostBRL,
    depreciationCostBRL,
    laborCostBRL,
    packagingCostBRL: input.packagingCostBRL,
    failureSurchargeBRL,
    totalCostReplacementBRL,
    totalCostPaidBRL,
  };
}
