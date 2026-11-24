import express, { Express } from 'express';
import cors from 'cors';
import 'express-async-errors';
import { errorHandler } from './errors/errorHandler';
import { filamentTypesRouter } from './routes/filamentTypes';
import { filamentSpoolsRouter } from './routes/filamentSpools';
import { maintenanceItemsRouter } from './routes/maintenanceItems';
import { printerAssetsRouter } from './routes/printerAssets';
import { energyConfigRouter } from './routes/energyConfig';
import { fiscalConfigRouter } from './routes/fiscalConfig';
import { channelsRouter } from './routes/channels';
import { printableModelsRouter } from './routes/printableModels';
import { printJobsRouter } from './routes/printJobs';
import { pricingRouter } from './routes/pricing';
import { salesRouter } from './routes/sales';
import { reservesRouter } from './routes/reserves';
import { printerStatusRouter } from './routes/printerStatus';
import { sourceCredentialsRouter } from './routes/sourceCredentials';
import { searchTermsRouter } from './routes/searchTerms';
import { discoveredModelsRouter } from './routes/discoveredModels';
import { mercadoLivreAuthRouter } from './routes/mercadoLivreAuth';
import { discoveryRouter } from './routes/discovery';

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
  app.use('/api/maintenance-items', maintenanceItemsRouter);
  app.use('/api/printer-assets', printerAssetsRouter);
  app.use('/api/energy-config', energyConfigRouter);
  app.use('/api/fiscal-config', fiscalConfigRouter);
  app.use('/api/channels', channelsRouter);
  app.use('/api/printable-models', printableModelsRouter);
  app.use('/api/print-jobs', printJobsRouter);
  app.use('/api/pricing', pricingRouter);
  app.use('/api/sales', salesRouter);
  app.use('/api/reserves', reservesRouter);
  app.use('/api/printer/status', printerStatusRouter);
  app.use('/api/source-credentials', sourceCredentialsRouter);
  app.use('/api/search-terms', searchTermsRouter);
  app.use('/api/discovered-models', discoveredModelsRouter);
  app.use('/api/auth/mercado-livre', mercadoLivreAuthRouter);
  app.use('/api/discovery', discoveryRouter);

  app.use(errorHandler);
  return app;
}
