import { SourceAdapter, RawListing } from './types';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

interface EtsyListing {
  url: string;
  title: string;
  images?: { url_170x135?: string }[];
  price?: { amount: number; divisor: number; currency_code: string };
  num_favorers?: number;
}

export const etsyAdapter: SourceAdapter = {
  name: 'etsy',

  async isConfigured() {
    const credentials = await getOrCreateSourceCredentials();
    return Boolean(credentials.etsy?.apiKey);
  },

  async search(term: string): Promise<RawListing[]> {
    const credentials = await getOrCreateSourceCredentials();
    const apiKey = credentials.etsy?.apiKey;
    if (!apiKey) throw new Error('Etsy não configurado');

    const url = `https://openapi.etsy.com/v3/application/listings/active?keywords=${encodeURIComponent(term)}`;
    const res = await fetch(url, { headers: { 'x-api-key': apiKey } });
    if (!res.ok) throw new Error(`Etsy respondeu ${res.status}`);

    const data = (await res.json()) as { results?: EtsyListing[] };
    return (data.results ?? []).map((item): RawListing => ({
      source: 'etsy',
      searchTerm: term,
      sourceUrl: item.url,
      title: item.title,
      imageUrl: item.images?.[0]?.url_170x135,
      observedPrice: item.price ? item.price.amount / item.price.divisor : undefined,
      observedPriceCurrency: item.price?.currency_code === 'USD' ? 'USD' : undefined,
      demandSignalRaw: item.num_favorers,
    }));
  },
};
