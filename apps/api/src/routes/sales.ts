import { Router } from 'express';
import { z } from 'zod';
import { solvePrice, calculateReserveContributions, compareFiscalRegimes } from '@fatia-certa/core';
import { ChannelModel } from '../models/Channel';
import { SaleModel, getTrailing12MonthRevenueBRL } from '../models/Sale';
import { ReserveLedgerEntryModel } from '../models/ReserveLedgerEntry';
import { getOrCreateFiscalConfig, toCoreFiscalConfig } from '../services/fiscalConfigService';
import { buildCostBreakdownForModel } from '../services/pricingService';
import { AppError } from '../errors/AppError';

const saleInput = z.object({
  modelId: z.string(),
  channelId: z.string(),
  quantity: z.number().int().positive(),
  fiscalRegime: z.enum(['pf', 'mei', 'simples']),
  desiredProfitBRL: z.number().nonnegative(),
  laborCostPerHourBRL: z.number().nonnegative(),
  packagingCostBRL: z.number().nonnegative(),
  estimatedSalesPerMonth: z.number().positive(),
});

export const salesRouter = Router();

salesRouter.get('/', async (_req, res) => {
  const items = await SaleModel.find().sort({ saleDate: -1 });
  res.json(items);
});

salesRouter.post('/', async (req, res) => {
  const data = saleInput.parse(req.body);

  const channel = await ChannelModel.findById(data.channelId);
  if (!channel) throw new AppError(404, 'Channel não encontrado');

  const costBreakdown = await buildCostBreakdownForModel(data.modelId, {
    laborCostPerHourBRL: data.laborCostPerHourBRL,
    packagingCostBRL: data.packagingCostBRL,
  });

  const channelFees = {
    feePercent: channel.feePercent,
    fixedFeeBRL: channel.fixedFeeBRL,
    paymentFeePercent: channel.paymentFeePercent,
  };

  let priceBRL: number;
  if (data.fiscalRegime === 'pf') {
    priceBRL = solvePrice({
      totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
      desiredProfitBRL: data.desiredProfitBRL,
      channel: channelFees,
      fiscalRegime: 'pf',
    }).priceBRL;
  } else {
    const fiscalConfigDoc = await getOrCreateFiscalConfig();
    const trailing12MonthRevenueBRL = await getTrailing12MonthRevenueBRL();
    const fiscalCompare = compareFiscalRegimes({
      totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
      desiredProfitBRL: data.desiredProfitBRL,
      channel: channelFees,
      fiscalConfig: toCoreFiscalConfig(fiscalConfigDoc as Parameters<typeof toCoreFiscalConfig>[0]),
      estimatedSalesPerMonth: data.estimatedSalesPerMonth,
      trailing12MonthRevenueBRL,
    });
    priceBRL = data.fiscalRegime === 'mei' ? fiscalCompare.mei.priceBRL : fiscalCompare.simples.priceBRL;
  }

  const reserveContributions = calculateReserveContributions(
    costBreakdown.filamentCostReplacementBRL,
    costBreakdown.wearCostBRL
  );

  const sale = await SaleModel.create({
    modelId: data.modelId,
    channelId: data.channelId,
    quantity: data.quantity,
    priceBRL,
    fiscalRegimeAtSale: data.fiscalRegime,
    costBreakdown,
    reserveContributions,
  });

  try {
    await ReserveLedgerEntryModel.create([
      {
        reserveType: 'filament',
        direction: 'credit',
        amountBRL: reserveContributions.filamentReserveBRL * data.quantity,
        relatedSaleId: sale._id,
        note: `Venda ${sale._id}`,
      },
      {
        reserveType: 'maintenance',
        direction: 'credit',
        amountBRL: reserveContributions.maintenanceReserveBRL * data.quantity,
        relatedSaleId: sale._id,
        note: `Venda ${sale._id}`,
      },
    ]);
  } catch (err) {
    // Evita uma venda "órfã" sem crédito nas reservas — sem transação Mongo
    // disponível (instância standalone), desfazemos a venda manualmente.
    // Compensação em duas etapas, melhor esforço: se `.create([...])` falhou
    // parcialmente (ex.: persistiu a 1ª entrada e falhou na validação da 2ª),
    // pode haver lançamentos órfãos apontando para esta Sale que estamos prestes
    // a excluir — removemos esses lançamentos primeiro. Cada etapa é isolada em
    // seu próprio try/catch para que uma falha na limpeza não mascare o erro
    // original (e nunca o substitua).
    try {
      await ReserveLedgerEntryModel.deleteMany({ relatedSaleId: sale._id });
    } catch (cleanupErr) {
      // eslint-disable-next-line no-console
      console.error('Falha ao limpar lançamentos de reserva órfãos durante rollback:', cleanupErr);
    }
    try {
      await SaleModel.findByIdAndDelete(sale._id);
    } catch (cleanupErr) {
      // eslint-disable-next-line no-console
      console.error('Falha ao excluir Sale durante rollback:', cleanupErr);
    }
    throw err;
  }

  res.status(201).json(sale);
});
