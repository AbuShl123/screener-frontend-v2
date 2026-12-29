import type { Exchange } from '@/features/orderbook/exchanges';
import { MARKETS, venueKey, type Market } from '@/features/orderbook/types';
import type { CustomRule, Instrument, TierThreshold } from './schemas';
import { tiersSignature } from './rulesValidation';
import { parseVenue } from './tickerPool';

/**
 * Venues for the classification-rule picker. A rule targets one `(exchange, market, symbol)`
 * book, and each `GET /api/tickers` row is one valid target, so that response alone decides
 * which venues a ticker can have a rule on. The exchange registry only supplies the order.
 */

/** One `(exchange, market)` pair, e.g. Binance Spot. */
export interface Venue {
  key: string; // venueKey(exchange, market)
  exchange: Exchange;
  market: Market;
}

export const toVenue = (exchange: Exchange, market: Market): Venue => ({
  key: venueKey(exchange, market),
  exchange,
  market,
});

export type VenueCompare = (a: Venue, b: Venue) => number;

/** Registry order, then SPOT before FUTURES. Exchanges the registry doesn't list go last. */
export function venueOrder(ids: readonly Exchange[]): VenueCompare {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const rankOf = (id: Exchange) => rank.get(id) ?? ids.length;
  return (a, b) =>
    rankOf(a.exchange) - rankOf(b.exchange) ||
    (a.exchange < b.exchange ? -1 : a.exchange > b.exchange ? 1 : 0) ||
    MARKETS.indexOf(a.market) - MARKETS.indexOf(b.market);
}

/** Every tracked symbol (alphabetical) → the venues that list it (in `compare` order). */
export function buildVenueIndex(
  instruments: readonly Instrument[],
  compare: VenueCompare,
): Map<string, Venue[]> {
  const parsed = new Map<string, Venue | null>(); // a few venues, thousands of rows
  const bySymbol = new Map<string, Venue[]>();
  for (const { venue: raw, symbol } of instruments) {
    let venue = parsed.get(raw);
    if (venue === undefined) {
      const parts = parseVenue(raw);
      venue = parts && toVenue(parts.exchange, parts.market);
      parsed.set(raw, venue);
    }
    if (!venue) continue;
    const list = bySymbol.get(symbol);
    if (list) list.push(venue);
    else bySymbol.set(symbol, [venue]);
  }
  for (const list of bySymbol.values()) list.sort(compare);
  return new Map([...bySymbol].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Custom rules of one ticker that share identical thresholds: one row of "Your custom rules". */
export interface RuleGroup {
  symbol: string;
  tiers: TierThreshold[];
  venues: Venue[];
}

export function groupRules(rules: readonly CustomRule[], compare: VenueCompare): RuleGroup[] {
  const groups = new Map<string, RuleGroup>();
  for (const { exchange, market, symbol, tiers } of rules) {
    const id = `${symbol}|${tiersSignature(tiers)}`;
    const venue = toVenue(exchange, market);
    const group = groups.get(id);
    if (group) group.venues.push(venue);
    else groups.set(id, { symbol, tiers, venues: [venue] });
  }
  for (const g of groups.values()) g.venues.sort(compare);
  return [...groups.values()].sort(
    (a, b) =>
      (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0) || compare(a.venues[0], b.venues[0]),
  );
}
