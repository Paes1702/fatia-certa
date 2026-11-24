import { SourceCredentialsModel } from '../models/SourceCredentials';

export async function getOrCreateSourceCredentials() {
  // O Mercado Livre deixou de usar OAuth: tokens antigos que ainda estejam salvos são apagados
  // para não ficarem guardados nem serem servidos pela API. O filtro torna isso um no-op depois
  // da primeira limpeza.
  await SourceCredentialsModel.collection.updateOne(
    { _id: 'singleton', mercadoLivre: { $exists: true } } as never,
    { $unset: { mercadoLivre: '' } }
  );
  const existing = await SourceCredentialsModel.findById('singleton');
  if (existing) return existing;
  return SourceCredentialsModel.create({ _id: 'singleton' });
}
