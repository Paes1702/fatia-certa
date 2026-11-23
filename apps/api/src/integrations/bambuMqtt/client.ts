import mqtt, { MqttClient } from 'mqtt';
import { PrinterAssetModel } from '../../models/PrinterAsset';
import { FilamentSpoolModel } from '../../models/FilamentSpool';
import { PrintJobModel } from '../../models/PrintJob';
import { parseReport } from './reportParser';
import { createJobTracker, JobTrackerDeps } from './jobTracker';
import { setStatus } from './statusStore';

const MAX_BACKOFF_MS = 60000;

export async function startBambuMqttIfConfigured(): Promise<MqttClient | null> {
  const printerAsset = await PrinterAssetModel.findOne();
  if (!printerAsset?.mqttEnabled || !printerAsset.ipAddress || !printerAsset.accessCode || !printerAsset.serialNumber) {
    return null;
  }

  const { ipAddress, accessCode, serialNumber } = printerAsset;
  let backoffMs = 1000;

  const deps: JobTrackerDeps = {
    getAmsTraySlots: async () => {
      const asset = await PrinterAssetModel.findOne();
      return (asset?.amsTraySlots ?? []).map((s) => ({
        slotIndex: s.slotIndex,
        filamentTypeId: s.filamentTypeId ? s.filamentTypeId.toString() : null,
      }));
    },
    getReferenceSpool: async (filamentTypeId: string) => {
      const spool = await FilamentSpoolModel.findOne({ filamentTypeId, remainingG: { $gt: 0 } }).sort({ purchaseDate: -1 });
      return spool ? { weightBoughtG: spool.weightBoughtG } : null;
    },
  };
  const tracker = createJobTracker(deps);

  function connect(): MqttClient | null {
    // mqtt.connect() pode lançar de forma SÍNCRONA (ex.: ipAddress com formato inválido).
    // Isso também é chamado de dentro de um setTimeout (reconexão), onde um throw não
    // tratado vira uma exceção não capturada que derruba o processo — ver Finding 1.
    try {
      const client = mqtt.connect(`mqtts://${ipAddress}:8883`, {
        username: 'bblp',
        password: accessCode,
        rejectUnauthorized: false,
        reconnectPeriod: 0,
      });

      client.on('connect', () => {
        backoffMs = 1000;
        client.subscribe(`device/${serialNumber}/report`);
        client.publish(`device/${serialNumber}/request`, JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } }));
      });

      client.on('message', async (_topic, payload) => {
        try {
          const raw = JSON.parse(payload.toString('utf-8'));
          const report = parseReport(raw);
          if (!report) return;

          setStatus({
            connected: true,
            gcodeState: report.gcodeState,
            percent: report.percent ?? undefined,
            remainingMinutes: report.remainingMinutes ?? undefined,
            currentFileName: report.fileName ?? undefined,
          });

          const draft = await tracker.handleReport(report);
          if (draft) {
            await PrintJobModel.create({
              source: 'mqtt',
              status: 'pending_review',
              actualPrintTimeMinutes: draft.actualPrintTimeMinutes,
              success: draft.success,
              failureReason: draft.failureReason,
              sourceFileName: draft.sourceFileName ?? undefined,
              inferredFilamentUsages: draft.inferredFilamentUsages,
              inferenceUncertain: draft.inferenceUncertain,
            });
          }
        } catch (err) {
          // eslint-disable-next-line no-console
          console.error('Falha ao processar mensagem MQTT da impressora:', err);
        }
      });

      client.on('error', (err) => {
        // eslint-disable-next-line no-console
        console.error('Erro de conexão MQTT com a impressora:', err);
      });

      client.on('close', () => {
        setStatus({ connected: false });
        setTimeout(() => {
          backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
          connect();
        }, backoffMs);
      });

      return client;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Falha ao conectar ao MQTT da impressora:', err);
      setStatus({ connected: false });
      setTimeout(() => {
        backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
        connect();
      }, backoffMs);
      return null;
    }
  }

  return connect();
}
