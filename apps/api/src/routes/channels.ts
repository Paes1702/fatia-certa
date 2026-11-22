import { Router } from 'express';
import { z } from 'zod';
import { ChannelModel } from '../models/Channel';
import { AppError } from '../errors/AppError';

const channelInput = z.object({
  name: z.string().min(1),
  type: z.enum(['marketplace', 'pessoal', 'b2b']),
  feePercent: z.number().min(0).max(1),
  fixedFeeBRL: z.number().nonnegative(),
  paymentFeePercent: z.number().min(0).max(1),
  requiresInvoice: z.boolean(),
});

export const channelsRouter = Router();

channelsRouter.get('/', async (_req, res) => {
  const items = await ChannelModel.find().sort({ name: 1 });
  res.json(items);
});

channelsRouter.post('/', async (req, res) => {
  const data = channelInput.parse(req.body);
  const created = await ChannelModel.create(data);
  res.status(201).json(created);
});

channelsRouter.get('/:id', async (req, res) => {
  const item = await ChannelModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'Channel não encontrado');
  res.json(item);
});

channelsRouter.patch('/:id', async (req, res) => {
  const data = channelInput.partial().parse(req.body);
  const updated = await ChannelModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'Channel não encontrado');
  res.json(updated);
});

channelsRouter.delete('/:id', async (req, res) => {
  const deleted = await ChannelModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'Channel não encontrado');
  res.status(204).send();
});
