import { Router } from 'express';
import { getDiscoveryProgress, runDiscovery } from '../integrations/modelDiscovery/orchestrator';

export const discoveryRouter = Router();

discoveryRouter.post('/search', (_req, res) => {
  runDiscovery().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Erro ao rodar a varredura de descoberta de modelos:', err);
  });
  res.status(202).json({ started: true });
});

discoveryRouter.get('/status', (_req, res) => {
  res.json(getDiscoveryProgress());
});
