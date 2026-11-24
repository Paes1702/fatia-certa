import { SearchTermModel } from '../../models/SearchTerm';
import { DiscoveredModelModel } from '../../models/DiscoveredModel';
import { SourceAdapter, RawListing, ListingForScoring, SourceBlockedError, SourceName } from './types';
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
/** Depois que uma fonte bloqueia a busca, ela não é consultada de novo por este período. */
const BLOCK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const blockedUntil: Partial<Record<SourceName, number>> = {};

export function __resetBlockCooldownsForTests(): void {
  for (const source of Object.keys(blockedUntil) as SourceName[]) delete blockedUntil[source];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { getDiscoveryProgress };

async function endSessionSafely(adapter: SourceAdapter): Promise<void> {
  try {
    await adapter.endSession?.();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`Erro ao encerrar a sessão da fonte ${adapter.name}:`, err);
  }
}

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
  if (scored.length === 0) {
    // A term that genuinely returns zero listings still needs a cache marker, otherwise the
    // cache-check below never finds anything for this (source, term) pair and re-scrapes it on
    // every single run — the worst case for both the 24h caching requirement and politeness
    // toward the scraped sites. isEmptyMarker docs carry no listing-identifying fields and are
    // filtered out of GET /api/discovered-models.
    await DiscoveredModelModel.create({ source, searchTerm: term, isEmptyMarker: true, cachedUntil });
    return [];
  }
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

      // A source that recently served a block page (login wall, captcha, fake error page) is left
      // alone until its cooldown ends — retrying right away is what turns a soft block on the
      // user's home IP into a harder one.
      if ((blockedUntil[adapter.name] ?? 0) > Date.now()) {
        updateSourceProgress(adapter.name, { status: 'blocked' });
        continue;
      }

      updateSourceProgress(adapter.name, { status: 'searching' });

      try {
        await adapter.startSession?.();
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error(`Erro ao iniciar a sessão da fonte ${adapter.name}:`, err);
        updateSourceProgress(adapter.name, { status: 'unavailable' });
        await endSessionSafely(adapter);
        continue;
      }

      let totalResults = 0;
      let anyTermAttempted = false;
      let anyTermSucceeded = false;
      let blocked = false;

      // Each term is guarded independently: a transient failure on one saved search term (e.g. a
      // rate-limit error) must not stop the remaining terms for this adapter from being attempted.
      // A block is different: the source stops for the rest of the run (earlier terms' results stay).
      try {
        for (const termDoc of terms) {
          anyTermAttempted = true;
          try {
            const cachedExists = await DiscoveredModelModel.exists({
              source: adapter.name,
              searchTerm: termDoc.term,
              cachedUntil: { $gt: new Date() },
            });

            if (cachedExists) {
              // Exclude isEmptyMarker docs from the count — a cached "zero results" term must keep
              // reporting 0, not 1 (the marker itself), when its cache entry is reused.
              totalResults += await DiscoveredModelModel.countDocuments({
                source: adapter.name,
                searchTerm: termDoc.term,
                isEmptyMarker: { $ne: true },
              });
              anyTermSucceeded = true;
              continue;
            }

            await sleep(adapter.delayBeforeSearchMs?.() ?? RATE_LIMIT_MS);
            const rawListings = await adapter.search(termDoc.term);
            const saved = await scoreAndPersist(adapter.name, termDoc.term, rawListings);
            totalResults += saved.length;
            anyTermSucceeded = true;
          } catch (err) {
            if (err instanceof SourceBlockedError) {
              // eslint-disable-next-line no-console
              console.warn(`Fonte ${adapter.name} bloqueou a busca no termo "${termDoc.term}"; pausando por 6h.`, err.message);
              blockedUntil[adapter.name] = Date.now() + BLOCK_COOLDOWN_MS;
              blocked = true;
              break;
            }
            // eslint-disable-next-line no-console
            console.error(`Erro na varredura do termo "${termDoc.term}" na fonte ${adapter.name}:`, err);
          }
        }
      } finally {
        await endSessionSafely(adapter);
      }

      // No terms attempted at all (nothing saved to search) is a trivial success, same as before
      // this fix. Otherwise: 'done' if at least one term succeeded (reporting only the successful
      // terms' counts), 'unavailable' only if every single term failed. A block always wins.
      if (blocked) {
        updateSourceProgress(adapter.name, { status: 'blocked' });
      } else if (!anyTermAttempted || anyTermSucceeded) {
        updateSourceProgress(adapter.name, { status: 'done', resultCount: totalResults });
      } else {
        updateSourceProgress(adapter.name, { status: 'unavailable' });
      }
    }
  } finally {
    setDiscoveryProgress({ ...getDiscoveryProgress(), running: false });
  }
}
