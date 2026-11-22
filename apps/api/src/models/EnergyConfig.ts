import { Schema, model } from 'mongoose';

const energyConfigSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  tariffPerKwhBRL: { type: Number, required: true, min: 0 },
  currentFlag: { type: String, enum: ['verde', 'amarela', 'vermelha1', 'vermelha2'], required: true },
  flagSurchargePer100KwhBRL: {
    verde: { type: Number, required: true },
    amarela: { type: Number, required: true },
    vermelha1: { type: Number, required: true },
    vermelha2: { type: Number, required: true },
  },
  printerAveragePowerW: { type: Number, required: true, min: 1 },
});

export const EnergyConfigModel = model('EnergyConfig', energyConfigSchema, 'energyConfig');
