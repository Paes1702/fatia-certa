import { Router } from 'express';
import { getStatus } from '../integrations/bambuMqtt/statusStore';

export const printerStatusRouter = Router();

printerStatusRouter.get('/', (_req, res) => {
  res.json(getStatus());
});
