import { Schema, model, Types } from 'mongoose';

const sourceCredentialsSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  mercadoLivre: {
    clientId: { type: String },
    clientSecret: { type: String },
    accessToken: { type: String },
    refreshToken: { type: String },
    tokenExpiresAt: { type: Date },
  },
  etsy: {
    apiKey: { type: String },
  },
  thingiverse: {
    apiToken: { type: String },
  },
  defaultFilamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' },
});

export const SourceCredentialsModel = model('SourceCredentials', sourceCredentialsSchema, 'sourceCredentials');
