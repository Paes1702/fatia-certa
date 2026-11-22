import { Schema, model } from 'mongoose';

const filamentTypeSchema = new Schema(
  {
    name: { type: String, required: true },
    material: { type: String, required: true },
    brand: { type: String, required: true },
    color: { type: String, required: true },
    replacementPricePerKg: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

export const FilamentTypeModel = model('FilamentType', filamentTypeSchema, 'filamentTypes');
