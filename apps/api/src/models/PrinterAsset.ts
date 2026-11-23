import { Schema, model, Types } from 'mongoose';

const amsTraySlotSchema = new Schema(
  {
    slotIndex: { type: Number, required: true, min: 0, max: 3 },
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', default: null },
  },
  { _id: false }
);

function defaultAmsTraySlots() {
  return [0, 1, 2, 3].map((slotIndex) => ({ slotIndex, filamentTypeId: null }));
}

const printerAssetSchema = new Schema(
  {
    name: { type: String, required: true },
    purchasePriceBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
    ipAddress: { type: String },
    accessCode: { type: String },
    serialNumber: { type: String },
    mqttEnabled: { type: Boolean, default: false },
    amsTraySlots: { type: [amsTraySlotSchema], default: defaultAmsTraySlots },
  },
  { timestamps: true }
);

export const PrinterAssetModel = model('PrinterAsset', printerAssetSchema, 'printerAssets');
