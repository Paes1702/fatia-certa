import { SearchTermModel } from '../../models/SearchTerm';
import { DiscoveredModelModel } from '../../models/DiscoveredModel';
import { SourceAdapter, RawListing, ListingForScoring } from './types';
import { scoreListings } from './scoreEngine';
import { estimateMarginBRL } from '../../services/marginEstimateService';
import { mercadoLivreAdapter } from './mercadoLivre';
import { etsyAdapter } from './etsy';
import { thingiverseAdapter } from './thingiverse';
import { makerWorldAdapter } from './makerWorld';
import { printablesAdapter } from './printables';
import {
  getDiscoveryProgress,
  resetDiscoveryProgress,
  setDiscoveryProgress,
  updateSourceProgress,
} from './discoveryProgressStore';

const ADAPTERS: SourceAdapter[] = [mercadoLivreAdapter, etsyAdapter, thingiverseAdapter, makerWorldAdapter, printablesAdapter];
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { getDiscoveryProgress };

async function scoreAndPersist(source: string, term: string, rawListings: RawListing[]) {
  const listingsWithMargin: ListingForScoring[] = await Promise.all(
    rawListings.map(async (listing) => {
      const canEstimateMargin =
        listing.printTimeMinutes !== undefined &&
        listing.weightGramsEstimate !== undefined &&
        listing.observedPrice !== undefined &&
        listing.observedPriceCurrency === 'BRL';
      const marginEstimateBRL = canEstimateMargin
        ? await estimateMarginBRL({
            printTimeMinutes: listing.printTimeMinutes as number,
            weightGramsEstimate: listing.weightGramsEstimate as number,
            observedPriceBRL: listing.observedPrice as number,
          })
        : null;
      return { ...listing, marginEstimateBRL };
    })
  );

  const scored = scoreListings(listingsWithMargin);
  const cachedUntil = new Date(Date.now() + CACHE_DURATION_MS);

  await DiscoveredModelModel.deleteMany({ source, searchTerm: term });
  if (scored.length === 0) return [];
  return DiscoveredModelModel.insertMany(scored.map((item) => ({ ...item, cachedUntil })));
}

export async function runDiscovery(): Promise<void> {
  if (getDiscoveryProgress().running) return;
  resetDiscoveryProgress();

  try {
    const terms = await SearchTermModel.find();

    for (const adapter of ADAPTERS) {
      const configured = await adapter.isConfigured();
      if (!configured) {
        updateSourceProgress(adapter.name, { status: 'unconfigured' });
        continue;
      }

      updateSourceProgress(adapter.name, { status: 'searching' });
      let totalResults = 0;

      try {
        for (const termDoc of terms) {
          const cachedExists = await DiscoveredModelModel.exists({
            source: adapter.name,
            searchTerm: termDoc.term,
            cachedUntil: { $gt: new Date() },
          });

          if (cachedExists) {
            totalResults += await DiscoveredModelModel.countDocuments({ source: adapter.name, searchTerm: termDoc.term });
            continue;
          }

          await sleep(RATE_LIMIT_MS);
          const rawListings = await adapter.search(termDoc.term);
          const saved = await scoreAndPersist(adapter.name, termDoc.term, rawListings);
          totalResults += saved.length;
        }
        updateSourceProgress(adapter.name, { status: 'done', resultCount: totalResults });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(`Erro na varredura da fonte ${adapter.name}:`, err);
        updateSourceProgress(adapter.name, { status: 'unavailable' });
      }
    }
  } finally {
    setDiscoveryProgress({ ...getDiscoveryProgress(), running: false });
  }
}
