import { Schema, model, Types } from 'mongoose';

const reserveLedgerEntrySchema = new Schema({
  reserveType: { type: String, enum: ['filament', 'maintenance'], required: true },
  direction: { type: String, enum: ['credit', 'debit'], required: true },
  amountBRL: { type: Number, required: true, min: 0 },
  relatedSaleId: { type: Types.ObjectId, ref: 'Sale' },
  note: { type: String },
  date: { type: Date, default: Date.now },
});

export const ReserveLedgerEntryModel = model('ReserveLedgerEntry', reserveLedgerEntrySchema, 'reserveLedger');
