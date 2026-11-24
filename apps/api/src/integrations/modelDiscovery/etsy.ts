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
    return (data.results ?? []).map((item): RawListing => {
      // Etsy listings can be priced in any currency (CAD, EUR, GBP, ...), not just USD. We only
      // support labeling 'BRL' | 'USD' and don't do currency conversion, so a non-USD price can't
      // be correctly labeled — omit both the price and its currency rather than showing a bare
      // number with no (or a wrong) currency tag.
      const isUsd = item.price?.currency_code === 'USD';
      return {
        source: 'etsy',
        searchTerm: term,
        sourceUrl: item.url,
        title: item.title,
        imageUrl: item.images?.[0]?.url_170x135,
        observedPrice: isUsd && item.price ? item.price.amount / item.price.divisor : undefined,
        observedPriceCurrency: isUsd ? 'USD' : undefined,
        demandSignalRaw: item.num_favorers,
      };
    });
  },
};
