import { Schema, model, Types } from 'mongoose';

const filamentUsageSchema = new Schema(
  { filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' }, grams: { type: Number, min: 0 } },
  { _id: false }
);

const printJobSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel', required: true },
  source: { type: String, enum: ['manual', 'upload', 'mqtt'], default: 'manual' },
  actualPrintTimeMinutes: { type: Number, required: true, min: 0 },
  actualFilamentUsages: { type: [filamentUsageSchema], default: [] },
  success: { type: Boolean, required: true },
  failureReason: { type: String },
  date: { type: Date, default: Date.now },
});

export const PrintJobModel = model('PrintJob', printJobSchema, 'printJobs');
