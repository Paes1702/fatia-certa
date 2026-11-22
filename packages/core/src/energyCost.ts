import { EnergyConfig } from './types';
import { roundCurrency } from './money';

export function calculateEffectiveTariffPerKwh(config: EnergyConfig): number {
  const surcharge = config.flagSurchargePer100KwhBRL[config.currentFlag];
  return roundCurrency(config.tariffPerKwhBRL + surcharge / 100);
}

export function calculateEnergyCost(printTimeMinutes: number, config: EnergyConfig): number {
  const hours = printTimeMinutes / 60;
  const kw = config.printerAveragePowerW / 1000;
  const effectiveTariff = calculateEffectiveTariffPerKwh(config);
  return roundCurrency(kw * hours * effectiveTariff);
}
