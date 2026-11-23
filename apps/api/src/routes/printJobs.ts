import { Router } from 'express';
import { z } from 'zod';
import { PrintJobModel } from '../models/PrintJob';
import { AppError } from '../errors/AppError';

const printJobInput = z.object({
  modelId: z.string(),
  source: z.enum(['manual', 'upload', 'mqtt']).optional(),
  actualPrintTimeMinutes: z.number().nonnegative(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  success: z.boolean(),
  failureReason: z.string().optional(),
  date: z.coerce.date().optional(),
});

const confirmInput = z.object({
  modelId: z.string(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  actualPrintTimeMinutes: z.number().nonnegative().optional(),
  success: z.boolean().optional(),
  failureReason: z.string().optional(),
});

export const printJobsRouter = Router();

printJobsRouter.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.modelId) filter.modelId = req.query.modelId;
  if (req.query.status) filter.status = req.query.status;
  const items = await PrintJobModel.find(filter).sort({ date: -1 });
  res.json(items);
});

printJobsRouter.post('/', async (req, res) => {
  const data = printJobInput.parse(req.body);
  const created = await PrintJobModel.create({ ...data, source: data.source ?? 'manual', status: 'confirmed' });
  res.status(201).json(created);
});

printJobsRouter.patch('/:id/confirm', async (req, res) => {
  const data = confirmInput.parse(req.body);
  // Chaves ausentes (undefined) no objeto de update são descartadas pelo driver do
  // Mongo na serialização BSON — não sobrescrevem os valores já salvos no documento.
  const updated = await PrintJobModel.findByIdAndUpdate(req.params.id, { ...data, status: 'confirmed' }, { new: true });
  if (!updated) throw new AppError(404, 'PrintJob não encontrado');
  res.json(updated);
});

printJobsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrintJobModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrintJob não encontrado');
  res.status(204).send();
});

export async function getFailureRatePercent(modelId: string): Promise<number> {
  const jobs = await PrintJobModel.find({ modelId, status: 'confirmed' });
  if (jobs.length === 0) return 0;
  const failures = jobs.filter((j) => !j.success).length;
  const rawRate = failures / jobs.length;
  // Nunca confiar em mais de 50% de taxa de falha vinda de uma amostra pequena
  // (ex.: 1 impressão registrada e ela falhou = 100%, o que faria o core rejeitar
  // a cotação permanentemente). Isto é um teto pragmático de segurança, não uma
  // afirmação estatística.
  return Math.min(rawRate, 0.5);
}
