import { Router } from 'express';
import { z } from 'zod';
import { FilamentSpoolModel } from '../models/FilamentSpool';
import { AppError } from '../errors/AppError';

const filamentSpoolInput = z.object({
  filamentTypeId: z.string(),
  weightBoughtG: z.number().positive(),
  priceBoughtBRL: z.number().nonnegative(),
  purchaseDate: z.coerce.date(),
  remainingG: z.number().nonnegative().optional(),
});

export const filamentSpoolsRouter = Router();

filamentSpoolsRouter.get('/', async (_req, res) => {
  const items = await FilamentSpoolModel.find().sort({ purchaseDate: -1 });
  res.json(items);
});

filamentSpoolsRouter.post('/', async (req, res) => {
  const data = filamentSpoolInput.parse(req.body);
  const created = await FilamentSpoolModel.create({
    ...data,
    remainingG: data.remainingG ?? data.weightBoughtG,
  });
  res.status(201).json(created);
});

filamentSpoolsRouter.get('/:id', async (req, res) => {
  const item = await FilamentSpoolModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'FilamentSpool não encontrado');
  res.json(item);
});

filamentSpoolsRouter.patch('/:id', async (req, res) => {
  const data = filamentSpoolInput.partial().parse(req.body);
  const updated = await FilamentSpoolModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'FilamentSpool não encontrado');
  res.json(updated);
});

filamentSpoolsRouter.delete('/:id', async (req, res) => {
  const deleted = await FilamentSpoolModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'FilamentSpool não encontrado');
  res.status(204).send();
});

export async function getWeightedAvgPricePaidPerKg(filamentTypeId: string): Promise<number> {
  const spools = await FilamentSpoolModel.find({ filamentTypeId });
  if (spools.length === 0) return 0;
  const totalWeightG = spools.reduce((sum, s) => sum + s.weightBoughtG, 0);
  const totalPaidBRL = spools.reduce((sum, s) => sum + s.priceBoughtBRL, 0);
  if (totalWeightG === 0) return 0;
  return (totalPaidBRL / totalWeightG) * 1000;
}
