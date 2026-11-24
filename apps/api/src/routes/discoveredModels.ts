import { Router } from 'express';
import { DiscoveredModelModel } from '../models/DiscoveredModel';

export const discoveredModelsRouter = Router();

discoveredModelsRouter.get('/', async (req, res) => {
  // isEmptyMarker docs are a cache-bookkeeping device for source+term pairs with zero real
  // listings (see orchestrator.ts scoreAndPersist) — they must never reach the frontend.
  const filter: Record<string, unknown> = { isEmptyMarker: { $ne: true } };
  if (req.query.source) filter.source = req.query.source;
  if (req.query.searchTerm) filter.searchTerm = req.query.searchTerm;
  const items = await DiscoveredModelModel.find(filter).sort({ compositeScore: -1 });
  res.json(items);
});
