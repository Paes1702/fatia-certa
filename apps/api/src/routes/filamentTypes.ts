import { Router } from 'express';
import { z } from 'zod';
import { FilamentTypeModel } from '../models/FilamentType';
import { AppError } from '../errors/AppError';

const filamentTypeInput = z.object({
  name: z.string().min(1),
  material: z.string().min(1),
  brand: z.string().min(1),
  color: z.string().min(1),
  replacementPricePerKg: z.number().nonnegative(),
});

export const filamentTypesRouter = Router();

filamentTypesRouter.get('/', async (_req, res) => {
  const items = await FilamentTypeModel.find().sort({ name: 1 });
  res.json(items);
});

filamentTypesRouter.post('/', async (req, res) => {
  const data = filamentTypeInput.parse(req.body);
  const created = await FilamentTypeModel.create(data);
  res.status(201).json(created);
});

filamentTypesRouter.get('/:id', async (req, res) => {
  const item = await FilamentTypeModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'FilamentType não encontrado');
  res.json(item);
});

filamentTypesRouter.patch('/:id', async (req, res) => {
  const data = filamentTypeInput.partial().parse(req.body);
  const updated = await FilamentTypeModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'FilamentType não encontrado');
  res.json(updated);
});

filamentTypesRouter.delete('/:id', async (req, res) => {
  const deleted = await FilamentTypeModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'FilamentType não encontrado');
  res.status(204).send();
});
