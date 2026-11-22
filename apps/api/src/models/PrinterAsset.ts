import { Schema, model } from 'mongoose';

const printerAssetSchema = new Schema(
  {
    name: { type: String, required: true },
    purchasePriceBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);

export const PrinterAssetModel = model('PrinterAsset', printerAssetSchema, 'printerAssets');
