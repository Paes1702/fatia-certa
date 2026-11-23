import { Schema, model } from 'mongoose';

const scoreComponentsSchema = new Schema(
  {
    demand: { type: Number, default: null },
    throughput: { type: Number, default: null },
    volumeFit: { type: Number, default: null },
    margin: { type: Number, default: null },
  },
  { _id: false }
);

const discoveredModelSchema = new Schema({
  source: {
    type: String,
    enum: ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'],
    required: true,
  },
  searchTerm: { type: String, required: true },
  sourceUrl: { type: String, required: true },
  title: { type: String, required: true },
  imageUrl: { type: String },
  observedPrice: { type: Number },
  observedPriceCurrency: { type: String, enum: ['BRL', 'USD'] },
  demandSignalRaw: { type: Number },
  printTimeMinutes: { type: Number },
  weightGramsEstimate: { type: Number },
  fitsA1Volume: { type: Boolean, default: null },
  scoreComponents: { type: scoreComponentsSchema, default: () => ({}) },
  compositeScore: { type: Number, default: null },
  isPartialScore: { type: Boolean, default: true },
  discoveredAt: { type: Date, default: Date.now },
  cachedUntil: { type: Date, required: true },
});

export const DiscoveredModelModel = model('DiscoveredModel', discoveredModelSchema, 'discoveredModels');
