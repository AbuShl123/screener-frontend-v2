/**
 * Tier → data-viz color scale, shared by the order-book bars ([`OrderbookCard`]) and the
 * notification stripe ([`NotificationCard`]). These are the dashboard's chosen tier colors
 * (Dashboard template props tier1–4), NOT Tailwind theme tokens — they're tier-scale data-viz
 * values specific to this surface. The values live in `index.css` as CSS variables because they
 * differ per theme: a theme switch then recolors every bar without re-rendering any card.
 * Indexed by tier (1–4). Tier 0 does not exist on the wire (doc §3.5); index 0 is only a
 * placeholder so the array can be indexed by tier directly, and has no color.
 */
export const TIER_COLORS: readonly (string | null)[] = [
  null,
  'var(--tier-1)',
  'var(--tier-2)',
  'var(--tier-3)',
  'var(--tier-4)',
];

/** Bar background (`--tier-fill` is the design's `fillOpacity` prop) for a tier, or `transparent` for an out-of-range value (the socket is unvalidated). */
export function barBackground(tier: number): string {
  const color = TIER_COLORS[tier];
  return color ? `color-mix(in oklab, ${color} var(--tier-fill), transparent)` : 'transparent';
}
