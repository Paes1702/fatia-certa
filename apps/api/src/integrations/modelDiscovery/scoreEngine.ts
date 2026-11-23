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

  sorted.forEach((entry, rank) => {
    const percentile = sorted.length === 1 ? 100 : (rank / (sorted.length - 1)) * 100;
    result[entry.index] = roundScore(percentile);
  });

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
