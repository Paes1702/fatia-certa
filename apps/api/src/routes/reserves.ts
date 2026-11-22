import { Router } from 'express';
import { z } from 'zod';
import { roundCurrency } from '@fatia-certa/core';
import { ReserveLedgerEntryModel } from '../models/ReserveLedgerEntry';

export const reservesRouter = Router();

reservesRouter.get('/balance', async (_req, res) => {
  const rows = await ReserveLedgerEntryModel.aggregate([
    { $group: { _id: { reserveType: '$reserveType', direction: '$direction' }, total: { $sum: '$amountBRL' } } },
  ]);

  const balances = { filament: 0, maintenance: 0 };
  for (const row of rows) {
    const sign = row._id.direction === 'credit' ? 1 : -1;
    const type = row._id.reserveType as 'filament' | 'maintenance';
    balances[type] += sign * row.total;
  }

  res.json({
    filamentBalanceBRL: roundCurrency(balances.filament),
    maintenanceBalanceBRL: roundCurrency(balances.maintenance),
  });
});

const withdrawInput = z.object({
  reserveType: z.enum(['filament', 'maintenance']),
  amountBRL: z.number().positive(),
  note: z.string().min(1),
});

reservesRouter.post('/withdraw', async (req, res) => {
  const data = withdrawInput.parse(req.body);
  const entry = await ReserveLedgerEntryModel.create({
    reserveType: data.reserveType,
    direction: 'debit',
    amountBRL: data.amountBRL,
    note: data.note,
  });
  res.status(201).json(entry);
});
