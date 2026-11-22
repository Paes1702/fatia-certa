import { Router } from 'express';
import { z } from 'zod';
import { PrintableModelModel } from '../models/PrintableModel';
import { AppError } from '../errors/AppError';

const printableModelInput = z.object({
  name: z.string().min(1),
  sourceUrl: z.string().optional(),
  filamentUsages: z
    .array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() }))
    .min(1, 'Informe ao menos um uso de filamento'),
  printTimeMinutes: z.number().positive(),
  postProcessingMinutes: z.number().nonnegative().optional(),
  category: z.string().optional(),
});

export const printableModelsRouter = Router();

printableModelsRouter.get('/', async (_req, res) => {
  const items = await PrintableModelModel.find().sort({ name: 1 });
  res.json(items);
});

printableModelsRouter.post('/', async (req, res) => {
  const data = printableModelInput.parse(req.body);
  const created = await PrintableModelModel.create(data);
  res.status(201).json(created);
});

printableModelsRouter.get('/:id', async (req, res) => {
  const item = await PrintableModelModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'PrintableModel não encontrado');
  res.json(item);
});

printableModelsRouter.patch('/:id', async (req, res) => {
  const data = printableModelInput.partial().parse(req.body);
  const updated = await PrintableModelModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'PrintableModel não encontrado');
  res.json(updated);
});

printableModelsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrintableModelModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrintableModel não encontrado');
  res.status(204).send();
});
