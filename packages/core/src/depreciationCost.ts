import { PrinterAsset } from './types';
import { roundCurrency } from './money';

export function calculateDepreciationRatePerHour(assets: PrinterAsset[]): number {
  const rate = assets.reduce((sum, asset) => {
    if (asset.lifespanHours <= 0) {
      throw new Error(`Invalid lifespanHours for asset "${asset.name}": must be > 0`);
    }
    return sum + asset.purchasePriceBRL / asset.lifespanHours;
  }, 0);
  return roundCurrency(rate);
}

export function calculateDepreciationCost(printTimeMinutes: number, assets: PrinterAsset[]): number {
  const hours = printTimeMinutes / 60;
  return roundCurrency(calculateDepreciationRatePerHour(assets) * hours);
}
