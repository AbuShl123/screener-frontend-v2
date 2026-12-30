import { z } from 'zod';
import type { Market } from '@/features/orderbook/types';

/**
 * Zod validation for `GET /api/tickers` (REST → validated, per CLAUDE.md). Shape per
 * [`.claude/docs/changes/ticker-list-api.md`](../../../.claude/docs/changes/ticker-list-api.md)
 * §5: one row per `(venue, symbol)` instrument. These schemas are both the runtime
 * validator and the TS type source.
 */

export const instrumentSchema = z.object({
  id: z.number(), // debug only (process-local, reassigned on restart): never read, key on or store
  venue: z.string(), // `EXCHANGE_MARKET`, e.g. "BINANCE_SPOT"; open set
  symbol: z.string(), // normalized BASEQUOTE on every exchange
});

export const tickersResponseSchema = z.object({
  total: z.number(),
  byVenue: z.record(z.string(), z.number()),
  instruments: z.array(instrumentSchema),
});

export type Instrument = z.infer<typeof instrumentSchema>;
export type TickersResponse = z.infer<typeof tickersResponseSchema>;

/**
 * Classification-rule server-response schemas (REST → validated). Contract per
 * [`.claude/docs/classification-rule-api.md`](../../../.claude/docs/classification-rule-api.md)
 * — `GET /api/rules/default` and `GET /api/rules`. Both validator and TS-type source.
 *
 * The request-body shapes below (`PutRulesRequest` / `DeleteRulesRequest`) are plain TS
 * interfaces with NO runtime validation — same treatment as the auth request types, since
 * we author them and they never cross the wire untrusted.
 */

export const tierThresholdSchema = z.object({
  tier: z.number(), // 1–4
  minNotional: z.number(), // USD
  maxDistance: z.number(), // fraction, 0.05 = 5%
});

/** Each exchange has its own defaults. The deprecated top-level fields are not read. */
export const defaultRuleSchema = z.object({
  exchanges: z.partialRecord(
    z.string(), // open set, as in `/api/exchanges`
    z.object({
      highLiquiditySymbols: z.array(z.string()), // use `highLiquidityTiers` on this exchange
      normalTiers: z.array(tierThresholdSchema),
      highLiquidityTiers: z.array(tierThresholdSchema),
    }),
  ),
});

export const customRuleSchema = z.object({
  exchange: z.string(), // open set, as in `/api/exchanges`
  market: z.enum(['SPOT', 'FUTURES']),
  symbol: z.string(),
  tiers: z.array(tierThresholdSchema),
});

export const customRulesResponseSchema = z.array(customRuleSchema);

export type TierThreshold = z.infer<typeof tierThresholdSchema>;
export type DefaultRule = z.infer<typeof defaultRuleSchema>;
export type CustomRule = z.infer<typeof customRuleSchema>;

/** One `(exchange, market, symbol)` order book: the target of a `PUT`/`DELETE`. */
export interface RuleTarget {
  exchange: string;
  market: Market;
  symbol: string;
}

/** The canonical key of a rule: always all three fields, as in the feed (`EXCHANGE:MARKET:SYMBOL`). */
export const ruleKey = ({ exchange, market, symbol }: RuleTarget): string =>
  `${exchange}:${market}:${symbol}`;

/** `PUT /api/rules` body — bulk upsert (we always send one assignment, with one or more targets). */
export interface PutRulesRequest {
  assignments: { rule: { tiers: TierThreshold[] }; targets: RuleTarget[] }[];
}

/** `DELETE /api/rules` body — reset the listed targets to the default rule. */
export interface DeleteRulesRequest {
  targets: RuleTarget[];
}
