import { Router } from 'express';
import { z } from 'zod';
import { MaintenanceItemModel } from '../models/MaintenanceItem';
import { AppError } from '../errors/AppError';

// Valores de referência para a Bambu Lab A1 + AMS Lite de fábrica (spec §8) — editáveis.
const DEFAULT_MAINTENANCE_ITEMS = [
  { name: 'Bico (nozzle) 0.4mm', category: 'printer', replacementCostBRL: 25, lifespanHours: 250 },
  { name: 'Hotend completo', category: 'printer', replacementCostBRL: 180, lifespanHours: 1000 },
  { name: 'Tubo PTFE', category: 'printer', replacementCostBRL: 40, lifespanHours: 500 },
  { name: 'Correias XY', category: 'printer', replacementCostBRL: 60, lifespanHours: 2000 },
  { name: 'Chapa PEI', category: 'printer', replacementCostBRL: 150, lifespanHours: 300 },
  { name: 'Rodas de alimentação do AMS Lite (4x)', category: 'ams', replacementCostBRL: 90, lifespanHours: 1500 },
  { name: 'Lubrificação dos trilhos', category: 'printer', replacementCostBRL: 15, lifespanHours: 400 },
];

const maintenanceItemInput = z.object({
  name: z.string().min(1),
  category: z.enum(['printer', 'ams']),
  replacementCostBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
});

export const maintenanceItemsRouter = Router();

maintenanceItemsRouter.get('/', async (_req, res) => {
  const count = await MaintenanceItemModel.countDocuments();
  if (count === 0) {
    await MaintenanceItemModel.insertMany(DEFAULT_MAINTENANCE_ITEMS);
  }
  const items = await MaintenanceItemModel.find().sort({ name: 1 });
  res.json(items);
});

maintenanceItemsRouter.post('/', async (req, res) => {
  const data = maintenanceItemInput.parse(req.body);
  const created = await MaintenanceItemModel.create(data);
  res.status(201).json(created);
});

maintenanceItemsRouter.patch('/:id', async (req, res) => {
  const data = maintenanceItemInput.partial().parse(req.body);
  const updated = await MaintenanceItemModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'MaintenanceItem não encontrado');
  res.json(updated);
});

maintenanceItemsRouter.delete('/:id', async (req, res) => {
  const deleted = await MaintenanceItemModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'MaintenanceItem não encontrado');
  res.status(204).send();
});
