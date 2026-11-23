import 'dotenv/config';
import { createApp } from './app';
import { connectDb } from './db';
import { startBambuMqttIfConfigured } from './integrations/bambuMqtt/client';

const PORT = Number(process.env.PORT ?? 4000);
const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/fatia-certa';

async function main() {
  await connectDb(MONGO_URI);
  await startBambuMqttIfConfigured();
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    // eslint-disable-next-line no-console
    console.log(`Fatia Certa API ouvindo na porta ${PORT}`);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Falha ao iniciar a API:', err);
  process.exit(1);
});
