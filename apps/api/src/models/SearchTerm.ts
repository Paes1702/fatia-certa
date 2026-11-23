import { Schema, model } from 'mongoose';

const searchTermSchema = new Schema({
  term: { type: String, required: true, unique: true },
});

export const SearchTermModel = model('SearchTerm', searchTermSchema, 'searchTerms');
