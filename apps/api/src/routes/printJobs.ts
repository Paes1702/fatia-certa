import { Router } from 'express';
import { z } from 'zod';
import { PrintJobModel } from '../models/PrintJob';

const printJobInput = z.object({
  modelId: z.string(),
  source: z.enum(['manual', 'upload', 'mqtt']).optional(),
  actualPrintTimeMinutes: z.number().nonnegative(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  success: z.boolean(),
  failureReason: z.string().optional(),
  date: z.coerce.date().optional(),
});

export const printJobsRouter = Router();

printJobsRouter.get('/', async (req, res) => {
  const filter = req.query.modelId ? { modelId: req.query.modelId } : {};
  const items = await PrintJobModel.find(filter).sort({ date: -1 });
  res.json(items);
});

printJobsRouter.post('/', async (req, res) => {
  const data = printJobInput.parse(req.body);
  const created = await PrintJobModel.create({ ...data, source: data.source ?? 'manual' });
  res.status(201).json(created);
});

export async function getFailureRatePercent(modelId: string): Promise<number> {
  const jobs = await PrintJobModel.find({ modelId });
  if (jobs.length === 0) return 0;
  const failures = jobs.filter((j) => !j.success).length;
  const rawRate = failures / jobs.length;
  // Nunca confiar em mais de 50% de taxa de falha vinda de uma amostra pequena
  // (ex.: 1 impressão registrada e ela falhou = 100%, o que faria o core rejeitar
  // a cotação permanentemente). Isto é um teto pragmático de segurança, não uma
  // afirmação estatística.
  return Math.min(rawRate, 0.5);
}
