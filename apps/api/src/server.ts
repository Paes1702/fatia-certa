import 'dotenv/config';
import { createApp } from './app';
import { connectDb } from './db';
import { startBambuMqttIfConfigured } from './integrations/bambuMqtt/client';
import { backfillMissingStatus } from './startup/backfillMissingStatus';

const PORT = Number(process.env.PORT ?? 4000);
const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/fatia-certa';

async function main() {
  await connectDb(MONGO_URI);
  await backfillMissingStatus();
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    // eslint-disable-next-line no-console
    console.log(`Fatia Certa API ouvindo na porta ${PORT}`);
  });
  // Disparado sem await e com seu próprio .catch: uma falha aqui (ex.: ipAddress mal
  // formado fazendo mqtt.connect lançar de forma síncrona) nunca deve derrubar a API —
  // ver Finding 1 da revisão final de branch.
  startBambuMqttIfConfigured().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('MQTT da impressora indisponível:', err);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Falha ao iniciar a API:', err);
  process.exit(1);
});
