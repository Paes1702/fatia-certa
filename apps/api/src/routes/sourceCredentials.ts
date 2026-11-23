import { Router } from 'express';
import { z } from 'zod';
import { SourceCredentialsModel } from '../models/SourceCredentials';
import { getOrCreateSourceCredentials } from '../services/sourceCredentialsService';

const sourceCredentialsInput = z
  .object({
    mercadoLivre: z
      .object({
        clientId: z.string().optional(),
        clientSecret: z.string().optional(),
        accessToken: z.string().optional(),
        refreshToken: z.string().optional(),
        tokenExpiresAt: z.coerce.date().optional(),
      })
      .partial()
      .optional(),
    etsy: z.object({ apiKey: z.string().optional() }).partial().optional(),
    thingiverse: z.object({ apiToken: z.string().optional() }).partial().optional(),
    defaultFilamentTypeId: z.string().optional(),
  })
  .partial();

export const sourceCredentialsRouter = Router();

sourceCredentialsRouter.get('/', async (_req, res) => {
  const config = await getOrCreateSourceCredentials();
  res.json(config);
});

sourceCredentialsRouter.put('/', async (req, res) => {
  const data = sourceCredentialsInput.parse(req.body);
  await getOrCreateSourceCredentials();
  const update: Record<string, unknown> = {};
  if (data.mercadoLivre) {
    for (const [key, value] of Object.entries(data.mercadoLivre)) update[`mercadoLivre.${key}`] = value;
  }
  if (data.etsy) {
    for (const [key, value] of Object.entries(data.etsy)) update[`etsy.${key}`] = value;
  }
  if (data.thingiverse) {
    for (const [key, value] of Object.entries(data.thingiverse)) update[`thingiverse.${key}`] = value;
  }
  if (data.defaultFilamentTypeId !== undefined) update.defaultFilamentTypeId = data.defaultFilamentTypeId;

  const updated = await SourceCredentialsModel.findByIdAndUpdate('singleton', { $set: update }, { new: true });
  res.json(updated);
});
