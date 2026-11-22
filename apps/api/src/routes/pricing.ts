import { Router } from 'express';
import { z } from 'zod';
import { compareFiscalRegimes } from '@fatia-certa/core';
import { ChannelModel } from '../models/Channel';
import { getTrailing12MonthRevenueBRL } from '../models/Sale';
import { getOrCreateFiscalConfig, toCoreFiscalConfig } from '../services/fiscalConfigService';
import { buildCostBreakdownForModel } from '../services/pricingService';
import { AppError } from '../errors/AppError';

const pricingQuoteInput = z.object({
  modelId: z.string(),
  channelId: z.string(),
  desiredProfitBRL: z.number().nonnegative(),
  laborCostPerHourBRL: z.number().nonnegative(),
  packagingCostBRL: z.number().nonnegative(),
  estimatedSalesPerMonth: z.number().positive(),
});

export const pricingRouter = Router();

pricingRouter.post('/quote', async (req, res) => {
  const data = pricingQuoteInput.parse(req.body);

  const channel = await ChannelModel.findById(data.channelId);
  if (!channel) throw new AppError(404, 'Channel não encontrado');

  const costBreakdown = await buildCostBreakdownForModel(data.modelId, {
    laborCostPerHourBRL: data.laborCostPerHourBRL,
    packagingCostBRL: data.packagingCostBRL,
  });

  const fiscalConfigDoc = await getOrCreateFiscalConfig();
  const trailing12MonthRevenueBRL = await getTrailing12MonthRevenueBRL();

  const fiscalCompare = compareFiscalRegimes({
    totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
    desiredProfitBRL: data.desiredProfitBRL,
    channel: {
      feePercent: channel.feePercent,
      fixedFeeBRL: channel.fixedFeeBRL,
      paymentFeePercent: channel.paymentFeePercent,
    },
    fiscalConfig: toCoreFiscalConfig(fiscalConfigDoc as Parameters<typeof toCoreFiscalConfig>[0]),
    estimatedSalesPerMonth: data.estimatedSalesPerMonth,
    trailing12MonthRevenueBRL,
  });

  res.json({ costBreakdown, fiscalCompare });
});
