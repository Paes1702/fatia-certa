import { SourceCredentialsModel } from '../models/SourceCredentials';

export async function getOrCreateSourceCredentials() {
  const existing = await SourceCredentialsModel.findById('singleton');
  if (existing) return existing;
  return SourceCredentialsModel.create({ _id: 'singleton' });
}
