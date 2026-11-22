import { calculateCostBreakdown, CostBreakdown, EnergyConfig, FilamentTypeCostInfo } from '@fatia-certa/core';
import { PrintableModelModel } from '../models/PrintableModel';
import { FilamentTypeModel } from '../models/FilamentType';
import { PrinterAssetModel } from '../models/PrinterAsset';
import { getWeightedAvgPricePaidPerKg } from '../routes/filamentSpools';
import { getOrCreateEnergyConfig } from './energyConfigService';
import { getOrCreateMaintenanceItems } from './maintenanceItemsService';
import { getFailureRatePercent } from '../routes/printJobs';
import { AppError } from '../errors/AppError';

export interface BuildCostBreakdownOptions {
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
}

export async function buildCostBreakdownForModel(
  modelId: string,
  options: BuildCostBreakdownOptions
): Promise<CostBreakdown> {
  const printableModel = await PrintableModelModel.findById(modelId);
  if (!printableModel) throw new AppError(404, 'PrintableModel não encontrado');

  const printerAssets = await PrinterAssetModel.find();
  if (printerAssets.length === 0) {
    throw new AppError(
      400,
      'Configure ao menos um ativo de impressora (ex.: Bambu Lab A1 + AMS Lite) antes de cotar preços'
    );
  }

  const filamentTypesById = new Map<string, FilamentTypeCostInfo>();
  for (const usage of printableModel.filamentUsages) {
    const id = usage.filamentTypeId.toString();
    if (filamentTypesById.has(id)) continue;
    const filamentType = await FilamentTypeModel.findById(id);
    if (!filamentType) throw new AppError(404, `FilamentType ${id} não encontrado`);
    const weightedAvgPricePaidPerKg = await getWeightedAvgPricePaidPerKg(id);
    filamentTypesById.set(id, {
      replacementPricePerKg: filamentType.replacementPricePerKg,
      weightedAvgPricePaidPerKg,
    });
  }

  const energyConfig = await getOrCreateEnergyConfig();
  const maintenanceItems = await getOrCreateMaintenanceItems();
  const failureRatePercent = await getFailureRatePercent(modelId);

  return calculateCostBreakdown({
    filamentUsages: printableModel.filamentUsages.map((u) => ({
      filamentTypeId: u.filamentTypeId.toString(),
      grams: u.grams,
    })),
    filamentTypesById,
    printTimeMinutes: printableModel.printTimeMinutes,
    postProcessingMinutes: printableModel.postProcessingMinutes,
    laborCostPerHourBRL: options.laborCostPerHourBRL,
    packagingCostBRL: options.packagingCostBRL,
    failureRatePercent,
    energyConfig: energyConfig as unknown as EnergyConfig,
    maintenanceItems,
    printerAssets,
  });
}
