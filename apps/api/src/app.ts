import express, { Express } from 'express';
import cors from 'cors';
import 'express-async-errors';
import { errorHandler } from './errors/errorHandler';
import { filamentTypesRouter } from './routes/filamentTypes';
import { filamentSpoolsRouter } from './routes/filamentSpools';

export function createApp(): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Rotas de domínio são registradas aqui pelas Tasks 13-24, sempre antes do errorHandler.
  app.use('/api/filament-types', filamentTypesRouter);
  app.use('/api/filament-spools', filamentSpoolsRouter);

  app.use(errorHandler);
  return app;
}
