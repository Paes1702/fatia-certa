import * as cheerio from 'cheerio';
import { SourceAdapter, RawListing } from './types';
import { fetchHtml } from './htmlFetcher';

function parsePrintTimeToMinutes(text: string): number | undefined {
  const hoursMatch = text.match(/(\d+)\s*h/);
  const minutesMatch = text.match(/(\d+)\s*m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  if (!hoursMatch && !minutesMatch) return undefined;
  return hours * 60 + minutes;
}

export const makerWorldAdapter: SourceAdapter = {
  name: 'makerWorld',

  async isConfigured() {
    return true; // fonte pública, sem credencial
  },

  async search(term: string): Promise<RawListing[]> {
    const url = `https://makerworld.com/en/search/models?keyword=${encodeURIComponent(term)}`;
    const html = await fetchHtml(url, (h) => h.includes('model-card'));

    const $ = cheerio.load(html);
    const listings: RawListing[] = [];

    $('.model-card').each((_, element) => {
      const card = $(element);
      const link = card.find('.model-card__link').attr('href');
      const title = card.find('.model-card__title').first().text().trim();
      if (!link || !title) return;

      const imageUrl = card.find('.model-card__image').attr('src');
      const likesText = card.find('.model-card__likes').first().text().trim();
      const printTimeText = card.find('.model-card__print-time').first().text().trim();

      listings.push({
        source: 'makerWorld',
        searchTerm: term,
        sourceUrl: link,
        title,
        imageUrl,
        demandSignalRaw: likesText ? Number(likesText) : undefined,
        printTimeMinutes: printTimeText ? parsePrintTimeToMinutes(printTimeText) : undefined,
      });
    });

    return listings;
  },
};
