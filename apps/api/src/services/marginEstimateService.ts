import { calculateCostBreakdown, roundCurrency, EnergyConfig } from '@fatia-certa/core';
import { getOrCreateSourceCredentials } from './sourceCredentialsService';
import { getOrCreateEnergyConfig } from './energyConfigService';
import { getOrCreateMaintenanceItems } from './maintenanceItemsService';
import { getWeightedAvgPricePaidPerKg } from '../routes/filamentSpools';
import { FilamentTypeModel } from '../models/FilamentType';
import { PrinterAssetModel } from '../models/PrinterAsset';

export interface EstimateMarginInput {
  printTimeMinutes: number;
  weightGramsEstimate: number;
  observedPriceBRL: number;
}

export async function estimateMarginBRL(input: EstimateMarginInput): Promise<number | null> {
  const credentials = await getOrCreateSourceCredentials();
  if (!credentials.defaultFilamentTypeId) return null;

  const filamentTypeId = credentials.defaultFilamentTypeId.toString();
  const filamentType = await FilamentTypeModel.findById(filamentTypeId);
  if (!filamentType) return null;

  const printerAssets = await PrinterAssetModel.find();
  if (printerAssets.length === 0) return null;

  const weightedAvgPricePaidPerKg = await getWeightedAvgPricePaidPerKg(filamentTypeId);
  const energyConfig = await getOrCreateEnergyConfig();
  const maintenanceItems = await getOrCreateMaintenanceItems();

  const breakdown = calculateCostBreakdown({
    filamentUsages: [{ filamentTypeId, grams: input.weightGramsEstimate }],
    filamentTypesById: new Map([
      [filamentTypeId, { replacementPricePerKg: filamentType.replacementPricePerKg, weightedAvgPricePaidPerKg }],
    ]),
    printTimeMinutes: input.printTimeMinutes,
    postProcessingMinutes: 0,
    laborCostPerHourBRL: 0,
    packagingCostBRL: 0,
    failureRatePercent: 0,
    energyConfig: energyConfig as unknown as EnergyConfig,
    maintenanceItems,
    printerAssets,
  });

  return roundCurrency(input.observedPriceBRL - breakdown.totalCostReplacementBRL);
}
