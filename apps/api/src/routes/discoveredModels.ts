import { Router } from 'express';
import { DiscoveredModelModel } from '../models/DiscoveredModel';

export const discoveredModelsRouter = Router();

discoveredModelsRouter.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.source) filter.source = req.query.source;
  if (req.query.searchTerm) filter.searchTerm = req.query.searchTerm;
  const items = await DiscoveredModelModel.find(filter).sort({ compositeScore: -1 });
  res.json(items);
});
