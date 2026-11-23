import { Schema, model, Types } from 'mongoose';

const filamentUsageSchema = new Schema(
  { filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' }, grams: { type: Number, min: 0 } },
  { _id: false }
);

const inferredFilamentUsageSchema = new Schema(
  {
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', default: null },
    grams: { type: Number, min: 0, required: true },
    materialGuess: { type: String },
    colorGuess: { type: String },
  },
  { _id: false }
);

const printJobSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel' },
  source: { type: String, enum: ['manual', 'upload', 'mqtt'], default: 'manual' },
  status: { type: String, enum: ['pending_review', 'confirmed'], default: 'confirmed' },
  actualPrintTimeMinutes: { type: Number, required: true, min: 0 },
  actualFilamentUsages: { type: [filamentUsageSchema], default: [] },
  inferredFilamentUsages: { type: [inferredFilamentUsageSchema], default: [] },
  inferenceUncertain: { type: Boolean, default: false },
  sourceFileName: { type: String },
  success: { type: Boolean, required: true },
  failureReason: { type: String },
  date: { type: Date, default: Date.now },
});

export const PrintJobModel = model('PrintJob', printJobSchema, 'printJobs');
