import { ListingForScoring, ScoreComponents, ScoredListing } from './types';

function roundScore(value: number): number {
  return Math.round(value);
}

function computeDemandPercentiles(listings: ListingForScoring[]): (number | null)[] {
  const withSignal = listings
    .map((listing, index) => ({ index, value: listing.demandSignalRaw }))
    .filter((entry): entry is { index: number; value: number } => typeof entry.value === 'number');

  const sorted = [...withSignal].sort((a, b) => a.value - b.value);
  const result: (number | null)[] = listings.map(() => null);

  // Fewer than 3 listings with a defined demandSignalRaw isn't enough to meaningfully rank —
  // assigning a percentile (e.g. 100 for a lone listing, or 0/100 for two) would fabricate
  // differentiation the data doesn't support. Leave demand as null (N/D) in that case.
  if (sorted.length < 3) {
    return result;
  }

  // Group by equal values and assign average-rank percentiles (tie-aware)
  let i = 0;
  while (i < sorted.length) {
    const currentValue = sorted[i].value;
    const groupStart = i;

    // Find all entries with the same value
    while (i < sorted.length && sorted[i].value === currentValue) {
      i++;
    }
    const groupEnd = i - 1;

    // Compute average rank for this group
    const avgRank = (groupStart + groupEnd) / 2;
    const percentile = (avgRank / (sorted.length - 1)) * 100;

    // Assign the same percentile to all members of the group
    for (let j = groupStart; j <= groupEnd; j++) {
      result[sorted[j].index] = roundScore(percentile);
    }
  }

  return result;
}

function calculateThroughputScore(printTimeMinutes?: number): number | null {
  if (printTimeMinutes === undefined || printTimeMinutes <= 0) return null;
  const hours = printTimeMinutes / 60;
  if (hours <= 4) return 100;
  if (hours >= 12) return 0;
  return roundScore(100 - ((hours - 4) / (12 - 4)) * 100);
}

function calculateVolumeFitScore(fitsA1Volume?: boolean | null): number | null {
  if (fitsA1Volume === null || fitsA1Volume === undefined) return null;
  return fitsA1Volume ? 100 : 0;
}

function calculateMarginScore(
  marginEstimateBRL: number | null | undefined,
  observedPrice: number | undefined,
  observedPriceCurrency: 'BRL' | 'USD' | undefined
): number | null {
  if (observedPriceCurrency !== 'BRL') return null;
  if (marginEstimateBRL === null || marginEstimateBRL === undefined) return null;
  if (!observedPrice || observedPrice <= 0) return null;
  const marginPercent = marginEstimateBRL / observedPrice;
  return roundScore(Math.max(0, Math.min(100, marginPercent * 200)));
}

export function scoreListings(listings: ListingForScoring[]): ScoredListing[] {
  const demandPercentiles = computeDemandPercentiles(listings);

  return listings.map((listing, index) => {
    const components: ScoreComponents = {
      demand: demandPercentiles[index],
      throughput: calculateThroughputScore(listing.printTimeMinutes),
      volumeFit: calculateVolumeFitScore(listing.fitsA1Volume),
      margin: calculateMarginScore(listing.marginEstimateBRL, listing.observedPrice, listing.observedPriceCurrency),
    };

    const available = Object.values(components).filter((value): value is number => value !== null);
    const compositeScore = available.length > 0 ? roundScore(available.reduce((sum, v) => sum + v, 0) / available.length) : null;

    return {
      ...listing,
      scoreComponents: components,
      compositeScore,
      isPartialScore: available.length < 4,
    };
  });
}
