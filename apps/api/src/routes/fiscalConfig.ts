import { Router } from 'express';
import { z } from 'zod';
import { FiscalConfigModel } from '../models/FiscalConfig';
import { getOrCreateFiscalConfig } from '../services/fiscalConfigService';

const fiscalConfigInput = z
  .object({
    mei: z.object({
      dasMonthlyBRL: z.number().nonnegative(),
      annualRevenueLimitBRL: z.number().nonnegative(),
    }),
    simples: z.object({
      brackets: z.array(
        z.object({
          revenueUpToBRL: z.number().nullable(),
          effectiveRatePercent: z.number().min(0).max(1),
        })
      ),
    }),
  })
  .partial();

export const fiscalConfigRouter = Router();

fiscalConfigRouter.get('/', async (_req, res) => {
  const config = await getOrCreateFiscalConfig();
  res.json(config);
});

fiscalConfigRouter.put('/', async (req, res) => {
  const data = fiscalConfigInput.parse(req.body);
  await getOrCreateFiscalConfig();
  const updated = await FiscalConfigModel.findByIdAndUpdate('singleton', data, { new: true });
  res.json(updated);
});
