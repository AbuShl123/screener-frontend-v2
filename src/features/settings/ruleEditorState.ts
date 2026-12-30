import type { Exchange } from '@/features/orderbook/exchanges';
import { MARKETS, type Market } from '@/features/orderbook/types';
import { parseEditorRows, tiersSignature, toEditorRows, type EditorRow } from './rulesValidation';
import type { RuleGroup, Venue } from './ruleVenues';
import type { TierThreshold } from './schemas';

/**
 * State of the classification-rule editor and the pure logic of its "Copy to…" panel. The
 * editor edits ONE venue (`source`); the copy list only says which other venues get the same
 * thresholds on the next save. Taking a venue off it never touches that venue's saved rule.
 */

/** One "Copy to…" row: an exchange and its ticked markets. An exchange has at most one row. */
export interface CopyRow {
  exchange: Exchange;
  markets: readonly Market[];
}

/** An action that would replace the typed numbers, held while the user is asked to discard them. */
export type EditorAction =
  | { type: 'close' }
  /** Edit the first venue, with the others prefilled under "Copy to…". */
  | { type: 'open'; symbol: string; venues: readonly Venue[] }
  /** Reset a "Your custom rules" row that includes the venue being edited. */
  | { type: 'revert'; group: RuleGroup };

/** Venues of the last write, by what they follow now. One save can do both. */
export interface WriteNotice {
  saved: readonly Venue[];
  toDefault: readonly Venue[];
}

export interface EditorState {
  symbol: string;
  source: Venue;
  rows: EditorRow[];
  /** The edited venue's saved thresholds that `rows` started from (see `syncBaseline`). */
  baseline: readonly TierThreshold[];
  copyRows: readonly CopyRow[];
  /** Copy to every other venue; `copyRows` is kept for when the user goes back to choosing. */
  copyAll: boolean;
  /** Venue keys the open rule was loaded from or last saved to. */
  loaded: readonly string[];
  /** Result of the last write, until the next edit. */
  notice: WriteNotice | null;
  pending: EditorAction | null;
}

/** Venues the edited one can be copied to. */
export const otherVenues = (listed: readonly Venue[], source: Venue): Venue[] =>
  listed.filter((v) => v.key !== source.key);

export function openEditor(
  symbol: string,
  [source, ...copies]: readonly Venue[],
  listed: readonly Venue[],
  tiers: readonly TierThreshold[],
): EditorState {
  const others = otherVenues(listed, source);
  const copyKeys = new Set(copies.map((v) => v.key));
  const picked = others.filter((v) => copyKeys.has(v.key));
  return {
    symbol,
    source,
    rows: toEditorRows(tiers),
    baseline: tiers,
    copyRows: [...new Set(picked.map((v) => v.exchange))].map((exchange) => ({
      exchange,
      markets: picked.filter((v) => v.exchange === exchange).map((v) => v.market),
    })),
    copyAll: others.length > 0 && picked.length === others.length,
    loaded: [source.key, ...copyKeys],
    notice: null,
    pending: null,
  };
}

/** Has the user typed thresholds that differ from the saved ones? */
export const isDirty = (state: EditorState): boolean =>
  tiersSignature(parseEditorRows(state.rows)) !== tiersSignature(state.baseline);

/**
 * Follows a change of the edited venue's saved thresholds (a write from here, or a refetch that
 * brings an edit made in another tab or device). Untouched fields reload, so an old value never
 * poses as the user's edit; typed numbers are kept and compared with the new saved ones.
 * Returns the same object when nothing changed.
 */
export function syncBaseline(state: EditorState, saved: readonly TierThreshold[]): EditorState {
  if (tiersSignature(saved) === tiersSignature(state.baseline)) return state;
  if (!isDirty(state)) {
    return { ...state, baseline: saved, rows: toEditorRows(saved), notice: null, pending: null };
  }
  const next = { ...state, baseline: saved };
  return isDirty(next) ? next : { ...next, pending: null };
}

/** The venues currently selected under "Copy to…". */
export function selectedCopies(state: EditorState, listed: readonly Venue[]): Venue[] {
  const others = otherVenues(listed, state.source);
  if (state.copyAll) return others;
  return others.filter((v) =>
    state.copyRows.some((r) => r.exchange === v.exchange && r.markets.includes(v.market)),
  );
}

/**
 * Markets to tick on a newly picked exchange: the edited venue's market plus any already ticked
 * on the other rows, as far as the exchange lists them; if none match, everything it lists.
 */
export function marketsToTick(
  exchange: Exchange,
  others: readonly Venue[],
  source: Venue,
  otherRows: readonly CopyRow[],
): Market[] {
  const listed = others.filter((v) => v.exchange === exchange).map((v) => v.market);
  const inUse = listed.filter(
    (m) => m === source.market || otherRows.some((r) => r.markets.includes(m)),
  );
  return inUse.length > 0 ? inUse : listed;
}

export const toggleMarket = (row: CopyRow, market: Market): CopyRow => ({
  ...row,
  markets: MARKETS.filter((m) => (m === market) !== row.markets.includes(m)),
});
