import { MaintenanceItem } from './types';
import { roundCurrency } from './money';

export function calculateWearRatePerHour(items: MaintenanceItem[]): number {
  const rate = items.reduce((sum, item) => {
    if (item.lifespanHours <= 0) {
      throw new Error(`Invalid lifespanHours for maintenance item "${item.name}": must be > 0`);
    }
    return sum + item.replacementCostBRL / item.lifespanHours;
  }, 0);
  return roundCurrency(rate);
}

export function calculateWearCost(printTimeMinutes: number, items: MaintenanceItem[]): number {
  const hours = printTimeMinutes / 60;
  return roundCurrency(calculateWearRatePerHour(items) * hours);
}
