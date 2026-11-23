import { PrintJobModel } from '../models/PrintJob';

// Backfill idempotente: documentos de printJobs escritos antes desta branch (Fase 1/2)
// não têm o campo `status` — o `default: 'confirmed'` do Mongoose só se aplica na
// criação/leitura-e-regravação de um documento, NÃO retroativamente a uma query
// server-side. Sem isso, esses jobs antigos não batem nem com `status: 'confirmed'`
// nem com `status: 'pending_review'` e ficam invisíveis para getFailureRatePercent
// e para a tabela de histórico. Seguro de rodar repetidamente (idempotente).
export async function backfillMissingStatus(): Promise<void> {
  await PrintJobModel.updateMany({ status: { $exists: false } }, { $set: { status: 'confirmed' } });
}
