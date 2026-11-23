import { Router } from 'express';
import { z } from 'zod';
import { SearchTermModel } from '../models/SearchTerm';
import { AppError } from '../errors/AppError';

const searchTermInput = z.object({ term: z.string().min(1) });

export const searchTermsRouter = Router();

searchTermsRouter.get('/', async (_req, res) => {
  const items = await SearchTermModel.find().sort({ term: 1 });
  res.json(items);
});

searchTermsRouter.post('/', async (req, res) => {
  const data = searchTermInput.parse(req.body);
  const existing = await SearchTermModel.findOne({ term: data.term });
  if (existing) throw new AppError(400, 'Esse termo já está salvo');
  const created = await SearchTermModel.create(data);
  res.status(201).json(created);
});

searchTermsRouter.delete('/:id', async (req, res) => {
  const deleted = await SearchTermModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'Termo não encontrado');
  res.status(204).send();
});
