import { Router } from 'express';
import { z } from 'zod';
import { MaintenanceItemModel } from '../models/MaintenanceItem';
import { AppError } from '../errors/AppError';
import { getOrCreateMaintenanceItems } from '../services/maintenanceItemsService';

const maintenanceItemInput = z.object({
  name: z.string().min(1),
  category: z.enum(['printer', 'ams']),
  replacementCostBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
});

export const maintenanceItemsRouter = Router();

maintenanceItemsRouter.get('/', async (_req, res) => {
  const items = await getOrCreateMaintenanceItems();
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
