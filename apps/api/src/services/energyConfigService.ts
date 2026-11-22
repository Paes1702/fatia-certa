import { EnergyConfigModel } from '../models/EnergyConfig';

// Valores de referência (spec §8) — o usuário deve confirmar a tarifa da
// própria distribuidora e a bandeira vigente na conta de luz do mês.
const DEFAULT_ENERGY_CONFIG = {
  _id: 'singleton',
  tariffPerKwhBRL: 0.85,
  currentFlag: 'verde' as const,
  flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
  printerAveragePowerW: 150,
};

export async function getOrCreateEnergyConfig() {
  const existing = await EnergyConfigModel.findById('singleton');
  if (existing) return existing;
  return EnergyConfigModel.create(DEFAULT_ENERGY_CONFIG);
}
