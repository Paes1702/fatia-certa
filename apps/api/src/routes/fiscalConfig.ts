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
      brackets: z
        .array(
          z.object({
            revenueUpToBRL: z.number().nullable(),
            effectiveRatePercent: z.number().min(0).max(1),
          })
        )
        .min(1, 'Informe ao menos uma faixa')
        .superRefine((brackets, ctx) => {
          const terminalCount = brackets.filter((b) => b.revenueUpToBRL === null).length;
          if (terminalCount !== 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Deve haver exatamente uma faixa terminal com revenueUpToBRL null (sem limite)',
            });
          }
        }),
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
  const updated = await FiscalConfigModel.findByIdAndUpdate(
    'singleton',
    { ...data, atualizadoEm: new Date() },
    { new: true }
  );
  res.json(updated);
});
