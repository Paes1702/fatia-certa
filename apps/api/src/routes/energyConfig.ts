import { Router } from 'express';
import { z } from 'zod';
import { EnergyConfigModel } from '../models/EnergyConfig';
import { getOrCreateEnergyConfig } from '../services/energyConfigService';

const energyConfigInput = z
  .object({
    tariffPerKwhBRL: z.number().nonnegative(),
    currentFlag: z.enum(['verde', 'amarela', 'vermelha1', 'vermelha2']),
    flagSurchargePer100KwhBRL: z.object({
      verde: z.number().nonnegative(),
      amarela: z.number().nonnegative(),
      vermelha1: z.number().nonnegative(),
      vermelha2: z.number().nonnegative(),
    }),
    printerAveragePowerW: z.number().positive(),
  })
  .partial();

export const energyConfigRouter = Router();

energyConfigRouter.get('/', async (_req, res) => {
  const config = await getOrCreateEnergyConfig();
  res.json(config);
});

energyConfigRouter.put('/', async (req, res) => {
  const data = energyConfigInput.parse(req.body);
  await getOrCreateEnergyConfig();
  const updated = await EnergyConfigModel.findByIdAndUpdate('singleton', data, { new: true });
  res.json(updated);
});
