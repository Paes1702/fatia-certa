import { Schema, model, Types } from 'mongoose';

const saleSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel', required: true },
  channelId: { type: Types.ObjectId, ref: 'Channel', required: true },
  quantity: { type: Number, required: true, min: 1 },
  priceBRL: { type: Number, required: true, min: 0 },
  saleDate: { type: Date, default: Date.now },
  fiscalRegimeAtSale: { type: String, enum: ['pf', 'mei', 'simples'], required: true },
  costBreakdown: { type: Schema.Types.Mixed, required: true },
  reserveContributions: {
    filamentReserveBRL: { type: Number, required: true },
    maintenanceReserveBRL: { type: Number, required: true },
  },
});

export const SaleModel = model('Sale', saleSchema, 'sales');

export async function getTrailing12MonthRevenueBRL(): Promise<number> {
  const since = new Date();
  since.setFullYear(since.getFullYear() - 1);
  const sales = await SaleModel.find({ saleDate: { $gte: since } });
  return sales.reduce((sum, s) => sum + s.priceBRL * s.quantity, 0);
}
