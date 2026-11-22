import { Schema, model } from 'mongoose';

const maintenanceItemSchema = new Schema(
  {
    name: { type: String, required: true },
    category: { type: String, enum: ['printer', 'ams'], required: true },
    replacementCostBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);

export const MaintenanceItemModel = model('MaintenanceItem', maintenanceItemSchema, 'maintenanceItems');
