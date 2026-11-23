import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { PrintJobModel } from '../models/PrintJob';
import { AppError } from '../errors/AppError';
import { parseSliceFile } from '../services/sliceFileParser';
import { FilamentTypeModel } from '../models/FilamentType';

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
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string().min(1), grams: z.number().nonnegative() })).optional(),
  actualPrintTimeMinutes: z.number().nonnegative().optional(),
  success: z.boolean().optional(),
  failureReason: z.string().optional(),
});

export const printJobsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith('.3mf') || lower.endsWith('.gcode')) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Formato de arquivo não suportado — use .3mf ou .gcode'));
    }
  },
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function guessFilamentTypeId(materialGuess?: string, colorGuess?: string) {
  if (!materialGuess || !colorGuess) return null;
  const match = await FilamentTypeModel.findOne({
    material: new RegExp(`^${escapeRegex(materialGuess)}$`, 'i'),
    color: new RegExp(`^${escapeRegex(colorGuess)}$`, 'i'),
  });
  return match ? match._id : null;
}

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

printJobsRouter.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) throw new AppError(400, 'Nenhum arquivo enviado');

  let parsed;
  try {
    parsed = parseSliceFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    throw new AppError(400, err instanceof Error ? err.message : 'Falha ao interpretar o arquivo');
  }

  const inferredFilamentUsages = await Promise.all(
    parsed.filamentUsages.map(async (usage) => ({
      filamentTypeId: await guessFilamentTypeId(usage.materialGuess, usage.colorGuess),
      grams: usage.grams,
      materialGuess: usage.materialGuess,
      colorGuess: usage.colorGuess,
    }))
  );
  // Quando qualquer uso não pôde ser automaticamente mapeado a um FilamentType cadastrado
  // (o caso comum para upload: a cor do .3mf é um hex cru tipo #FFFFFFFF, que raramente bate
  // com o rótulo humano do FilamentType), marcamos o job como incerto para que o aviso
  // âmbar apareça na fila de confirmação em vez de passar silenciosamente.
  const inferenceUncertain = inferredFilamentUsages.some((u) => u.filamentTypeId === null);

  const created = await PrintJobModel.create({
    source: 'upload',
    status: 'pending_review',
    actualPrintTimeMinutes: parsed.printTimeMinutes,
    inferredFilamentUsages,
    inferenceUncertain,
    sourceFileName: req.file.originalname,
    success: true,
  });
  res.status(201).json(created);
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
