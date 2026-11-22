import { MaintenanceItemModel } from '../models/MaintenanceItem';

// Valores de referência para a Bambu Lab A1 + AMS Lite de fábrica (spec §8) — editáveis.
export const DEFAULT_MAINTENANCE_ITEMS = [
  { name: 'Bico (nozzle) 0.4mm', category: 'printer', replacementCostBRL: 25, lifespanHours: 250 },
  { name: 'Hotend completo', category: 'printer', replacementCostBRL: 180, lifespanHours: 1000 },
  { name: 'Tubo PTFE', category: 'printer', replacementCostBRL: 40, lifespanHours: 500 },
  { name: 'Correias XY', category: 'printer', replacementCostBRL: 60, lifespanHours: 2000 },
  { name: 'Chapa PEI', category: 'printer', replacementCostBRL: 150, lifespanHours: 300 },
  { name: 'Rodas de alimentação do AMS Lite (4x)', category: 'ams', replacementCostBRL: 90, lifespanHours: 1500 },
  { name: 'Lubrificação dos trilhos', category: 'printer', replacementCostBRL: 15, lifespanHours: 400 },
];

export async function getOrCreateMaintenanceItems() {
  const count = await MaintenanceItemModel.countDocuments();
  if (count === 0) {
    await MaintenanceItemModel.insertMany(DEFAULT_MAINTENANCE_ITEMS);
  }
  return MaintenanceItemModel.find().sort({ name: 1 });
}
