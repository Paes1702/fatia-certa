import { Schema, model } from 'mongoose';

const filamentUsageSchema = new Schema(
  {
    filamentTypeId: { type: Schema.Types.ObjectId, ref: 'FilamentType', required: true },
    grams: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const printableModelSchema = new Schema(
  {
    name: { type: String, required: true },
    sourceUrl: { type: String },
    filamentUsages: { type: [filamentUsageSchema], required: true },
    printTimeMinutes: { type: Number, required: true, min: 1 },
    postProcessingMinutes: { type: Number, required: true, min: 0, default: 0 },
    category: { type: String },
  },
  { timestamps: true }
);

export const PrintableModelModel = model('PrintableModel', printableModelSchema, 'models');
