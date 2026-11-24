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

export const printablesAdapter: SourceAdapter = {
  name: 'printables',

  async isConfigured() {
    return true; // fonte pública, sem credencial
  },

  async search(term: string): Promise<RawListing[]> {
    const url = `https://www.printables.com/search/models?q=${encodeURIComponent(term)}`;
    const html = await fetchHtml(url, (h) => h.includes('print-card'));

    const $ = cheerio.load(html);
    const listings: RawListing[] = [];

    $('.print-card').each((_, element) => {
      const card = $(element);
      const link = card.find('.print-card__link').attr('href');
      const title = card.find('.print-card__title').first().text().trim();
      if (!link || !title) return;

      const imageUrl = card.find('.print-card__image').attr('src');
      const likesText = card.find('.print-card__likes').first().text().trim();
      const printTimeText = card.find('.print-card__print-time').first().text().trim();

      listings.push({
        source: 'printables',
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
