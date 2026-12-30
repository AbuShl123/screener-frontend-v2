import type { Exchange } from '@/features/orderbook/exchanges';
import type { DefaultRule, TierThreshold } from './schemas';

/**
 * Form parse/format for the classification-rule editor, plus `validateTiers` — a
 * client-side mirror of the backend's per-tier checks (see
 * [`.claude/docs/classification-rule-api.md`](../../../.claude/docs/classification-rule-api.md)
 * "Per-Tier Checks") so the user gets instant feedback instead of a round-tripped `400`.
 *
 * The editor holds display strings (`"5,000,000"`, `"0.5"`); this module converts to/from
 * the wire model (`minNotional` USD number, `maxDistance` fraction). This is the "form-input"
 * Zod-adjacent concern kept separate from the server-response schemas in `schemas.ts` —
 * the same two-file split the auth module keeps (`schemas.ts` vs `validation.ts`).
 */

/** One row of the editor — a single tier's two threshold inputs, as display strings. */
export interface EditorRow {
  tier: number; // 1–4
  minNotional: string; // display, e.g. "5,000,000"
  maxDistancePct: string; // display percent, e.g. "0.5"
}

/** `5000000` → `"5,000,000"` (thousands separators for readability). */
export function formatNotional(n: number): string {
  return n.toLocaleString('en-US');
}

/** Fraction → trimmed percent string: `0.005` → `"0.5"`, `0.025` → `"2.5"` (template's `fmtPct`). */
export function formatPercent(fraction: number): string {
  return parseFloat((fraction * 100).toFixed(4)).toString();
}

/** Round without float noise; `NaN` stays `NaN`. */
const round = (n: number, decimals: number): number => Number(n.toFixed(decimals));

/** Blank or non-numeric text is `NaN`, so a cleared field can never be saved as 0. */
const toNumber = (s: string): number => (s === '' ? NaN : Number(s));

/** USD text → number, to the cent. Spaces, `$` and thousands commas are ignored. */
export function parseNotional(s: string): number {
  return round(toNumber(s.replace(/[\s,$]/g, '')), 2);
}

/**
 * Percent text → fraction (`"0.5"` → `0.005`), at the 4 percent decimals `formatPercent` shows.
 * A comma is a DECIMAL separator here (`"0,5"` is 0.5%, as Russian users type it): the value is
 * at most 10, so it can't be a thousands separator, and dropping it would save 5% instead.
 */
export function parsePercent(s: string): number {
  return round(toNumber(s.replace(/[\s%]/g, '').replace(',', '.')) / 100, 6);
}

/** Tiers in display order, **T4 → T1** (the API may return any order). */
export const sortTiers = (tiers: readonly TierThreshold[]): TierThreshold[] =>
  [...tiers].sort((a, b) => b.tier - a.tier);

/** Wire tiers → editor rows, T4 → T1. Each threshold becomes a display string. */
export function toEditorRows(tiers: readonly TierThreshold[]): EditorRow[] {
  return sortTiers(tiers).map((t) => ({
    tier: t.tier,
    minNotional: formatNotional(t.minNotional),
    maxDistancePct: formatPercent(t.maxDistance),
  }));
}

/** Editor rows → wire tiers. Unparseable fields are `NaN`; check with `validateTiers` before saving. */
export function parseEditorRows(rows: readonly EditorRow[]): TierThreshold[] {
  return rows.map((r) => ({
    tier: r.tier,
    minNotional: parseNotional(r.minNotional),
    maxDistance: parsePercent(r.maxDistancePct),
  }));
}

export const isMinNotionalValid = (n: number): boolean => Number.isFinite(n) && n >= 0;
export const isMaxDistanceValid = (d: number): boolean => d > 0 && d <= 0.1;

/**
 * The backend's per-tier rules. Structural guarantees (exactly four distinct tiers 1–4, valid
 * market, tracked symbol, ≤200 targets) are ensured by the UI and need no runtime guard here.
 *
 * Returns `null` when valid, else a stable `validation:` KEY (i18n §6.3) resolved with
 * `useValidationError()` where the editor renders it — never English here.
 */
export function validateTiers(tiers: readonly TierThreshold[]): string | null {
  if (!tiers.every((t) => isMinNotionalValid(t.minNotional))) return 'validation:rule.minNotional';
  if (!tiers.every((t) => isMaxDistanceValid(t.maxDistance))) return 'validation:rule.maxDistance';
  return null;
}

/**
 * Identity of a set of thresholds: two rules are "the same" when all eight numbers match at the
 * precision the editor works in, so a loaded rule always equals its own editor text.
 */
export function tiersSignature(tiers: readonly TierThreshold[]): string {
  return sortTiers(tiers)
    .map((t) => `${t.tier}:${round(t.minNotional, 2)}@${formatPercent(t.maxDistance)}`)
    .join('|');
}

/** Whether a symbol uses the high-liquidity default table on an exchange; each has its own list. */
export const isHighLiquidity = (def: DefaultRule, exchange: Exchange, symbol: string): boolean =>
  def.exchanges[exchange]?.highLiquiditySymbols.includes(symbol) ?? false;

/**
 * The default thresholds a symbol follows on an exchange without a custom rule. Empty only for an
 * exchange the cached defaults don't have, which the backend added after they were fetched.
 */
export function defaultTiersFor(
  def: DefaultRule,
  exchange: Exchange,
  symbol: string,
): TierThreshold[] {
  const tables = def.exchanges[exchange];
  if (!tables) return [];
  return isHighLiquidity(def, exchange, symbol) ? tables.highLiquidityTiers : tables.normalTiers;
}
