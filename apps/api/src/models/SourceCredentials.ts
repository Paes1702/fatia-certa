import { Schema, model, Types } from 'mongoose';

const sourceCredentialsSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  etsy: {
    apiKey: { type: String },
  },
  thingiverse: {
    apiToken: { type: String },
  },
  defaultFilamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' },
});

export const SourceCredentialsModel = model('SourceCredentials', sourceCredentialsSchema, 'sourceCredentials');
