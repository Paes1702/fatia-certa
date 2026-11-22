import { Schema, model } from 'mongoose';

const channelSchema = new Schema(
  {
    name: { type: String, required: true },
    type: { type: String, enum: ['marketplace', 'pessoal', 'b2b'], required: true },
    feePercent: { type: Number, required: true, min: 0, max: 1 },
    fixedFeeBRL: { type: Number, required: true, min: 0 },
    paymentFeePercent: { type: Number, required: true, min: 0, max: 1 },
    requiresInvoice: { type: Boolean, required: true },
  },
  { timestamps: true }
);

export const ChannelModel = model('Channel', channelSchema, 'channels');
