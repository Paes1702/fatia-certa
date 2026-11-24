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
  // sourceUrl/title are not `required` even though every real listing has them: a legitimately
  // empty search result (zero listings for a source+term) still needs a persisted cache marker
  // so it isn't re-scraped on every run (see isEmptyMarker below), and that marker has no
  // listing-identifying fields to set.
  sourceUrl: { type: String },
  title: { type: String },
  // Set only on the synthetic cache-bookkeeping document inserted for a source+term that
  // genuinely returned zero listings. The list route always filters these out.
  isEmptyMarker: { type: Boolean, default: false },
  imageUrl: { type: String },
  observedPrice: { type: Number },
  observedPriceCurrency: { type: String, enum: ['BRL', 'USD'] },
  demandSignalRaw: { type: Number },
  printTimeMinutes: { type: Number },
  weightGramsEstimate: { type: Number },
  fitsA1Volume: { type: Boolean, default: null },
  scoreComponents: { type: scoreComponentsSchema, default: () => ({}) },
  compositeScore: { type: Number, default: null },
  marginEstimateBRL: { type: Number, default: null },
  isPartialScore: { type: Boolean, default: true },
  discoveredAt: { type: Date, default: Date.now },
  cachedUntil: { type: Date, required: true },
});

export const DiscoveredModelModel = model('DiscoveredModel', discoveredModelSchema, 'discoveredModels');
