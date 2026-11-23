import { Router } from 'express';
import { z } from 'zod';
import { PrinterAssetModel } from '../models/PrinterAsset';
import { AppError } from '../errors/AppError';

const amsTraySlotInput = z.object({
  slotIndex: z.number().int().min(0).max(3),
  filamentTypeId: z.string().nullable(),
});

const printerAssetInput = z.object({
  name: z.string().min(1),
  purchasePriceBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
  ipAddress: z
    .string()
    .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, 'IP inválido — use o formato 192.168.0.50')
    .optional(),
  accessCode: z.string().optional(),
  serialNumber: z.string().optional(),
  mqttEnabled: z.boolean().optional(),
  amsTraySlots: z.array(amsTraySlotInput).length(4).optional(),
});

export const printerAssetsRouter = Router();

printerAssetsRouter.get('/', async (_req, res) => {
  const items = await PrinterAssetModel.find().sort({ name: 1 });
  res.json(items);
});

printerAssetsRouter.post('/', async (req, res) => {
  const data = printerAssetInput.parse(req.body);
  const created = await PrinterAssetModel.create(data);
  res.status(201).json(created);
});

printerAssetsRouter.patch('/:id', async (req, res) => {
  const data = printerAssetInput.partial().parse(req.body);
  const updated = await PrinterAssetModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'PrinterAsset não encontrado');
  res.json(updated);
});

printerAssetsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrinterAssetModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrinterAsset não encontrado');
  res.status(204).send();
});
