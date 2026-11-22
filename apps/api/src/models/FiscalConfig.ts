import { Schema, model } from 'mongoose';

const simplesBracketSchema = new Schema(
  {
    revenueUpToBRL: { type: Number, default: null },
    effectiveRatePercent: { type: Number, required: true, min: 0, max: 1 },
  },
  { _id: false }
);

const fiscalConfigSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  mei: {
    dasMonthlyBRL: { type: Number, required: true, min: 0 },
    annualRevenueLimitBRL: { type: Number, required: true, min: 0 },
  },
  simples: {
    brackets: { type: [simplesBracketSchema], required: true },
  },
  atualizadoEm: { type: Date, required: true },
});

export const FiscalConfigModel = model('FiscalConfig', fiscalConfigSchema, 'fiscalConfig');
