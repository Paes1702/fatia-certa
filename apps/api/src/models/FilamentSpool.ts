import { Schema, model, Types } from 'mongoose';

const filamentSpoolSchema = new Schema(
  {
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', required: true },
    weightBoughtG: { type: Number, required: true, min: 1 },
    priceBoughtBRL: { type: Number, required: true, min: 0 },
    purchaseDate: { type: Date, required: true },
    remainingG: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

export const FilamentSpoolModel = model('FilamentSpool', filamentSpoolSchema, 'filamentSpools');
