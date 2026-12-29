import { useTranslation } from 'react-i18next';
import { ExchangeLogo } from '@/features/orderbook/components/ExchangeLogo';
import { exchangeMeta } from '@/features/orderbook/exchanges';
import { fmtMoney, fmtSymbol } from '@/features/orderbook/format';
import { formatPercent } from '../rulesValidation';
import type { RuleGroup, Venue } from '../ruleVenues';
import type { TierThreshold } from '../schemas';
import { MarketTag, NeutralTag, useVenueText } from './ruleBits';

/**
 * The "Your custom rules" list: one row per ticker + identical thresholds, so a rule shared by
 * several venues reads, edits and reverts as one. Edit opens the first venue with the others
 * prefilled under "Copy to…"; Revert resets every venue of the row.
 *
 * The API keeps a rule whose ticker was delisted (or whose exchange was switched off). It has no
 * effect and can't be saved again, so it is shown dimmed and can only be reverted.
 */

/** `$200K–$5.00M · 0.5–4%` — tier-1 (tightest) through tier-4 (widest) span. */
export function ruleSummary(tiers: readonly TierThreshold[]): string {
  const t1 = tiers.find((t) => t.tier === 1);
  const t4 = tiers.find((t) => t.tier === 4);
  if (!t1 || !t4) return '';
  return `${fmtMoney(t1.minNotional)}–${fmtMoney(t4.minNotional)} · ${formatPercent(
    t1.maxDistance,
  )}–${formatPercent(t4.maxDistance)}%`;
}

interface CustomRulesListProps {
  groups: readonly RuleGroup[];
  /** Venues that list a symbol, or `null` while the ticker list isn't available. */
  listedVenues: (symbol: string) => readonly Venue[] | null;
  busy: boolean;
  /** Is this group's revert the write in flight? */
  isReverting: (group: RuleGroup) => boolean;
  onEdit: (symbol: string, venues: readonly Venue[]) => void;
  onRevert: (group: RuleGroup) => void;
}

export function CustomRulesList({
  groups,
  listedVenues,
  busy,
  isReverting,
  onEdit,
  onRevert,
}: CustomRulesListProps) {
  const { t } = useTranslation('settings');
  const venueText = useVenueText();

  if (groups.length === 0) {
    return (
      <div className="rounded-[10px] border border-dashed border-border-input px-[13px] py-4
                      text-center font-mono text-[13px] tracking-[0.03em] text-text-dim">
        {t('rules.yourRules.empty')}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-raised">
      {groups.map((group) => {
        const { symbol, venues } = group;
        const listed = listedVenues(symbol);
        const isListed = (v: Venue) => !listed || listed.some((l) => l.key === v.key);
        const editable = listed ? venues.filter(isListed) : [];
        const coversAll =
          listed !== null &&
          venues.length > 1 &&
          venues.length === listed.length &&
          venues.every(isListed);
        const exchanges = [...new Set(venues.map((v) => v.exchange))];
        const names = venueText.names(venues);
        return (
          <div
            key={`${symbol}|${venues.map((v) => v.key).join()}`}
            className="flex flex-wrap items-center gap-2.5 border-b border-border-subtle px-4 py-3.5 last:border-b-0"
          >
            <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-2">
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-mono text-[14px] tracking-[0.02em] text-text-strong">
                  {fmtSymbol(symbol)}
                </span>
                <span className="font-mono text-[12px] tracking-[0.02em] text-text-muted">
                  {ruleSummary(group.tiers)}
                </span>
              </span>
              <span className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-text-secondary">
                {coversAll
                  ? t('rules.list.allExchanges')
                  : exchanges.map((exchange) => {
                      const own = venues.filter((v) => v.exchange === exchange);
                      return (
                        <span key={exchange} className="inline-flex items-center gap-1.5">
                          <ExchangeLogo id={exchange} alt="" className="size-[13px] flex-none" />
                          {exchangeMeta(exchange).label}
                          {own.map((v) => (
                            <MarketTag
                              key={v.key}
                              market={v.market}
                              className={isListed(v) ? '' : 'opacity-40'}
                            />
                          ))}
                          {!own.every(isListed) && <NeutralTag>{t('rules.list.inactive')}</NeutralTag>}
                        </span>
                      );
                    })}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onEdit(symbol, editable)}
              disabled={busy || editable.length === 0}
              title={t('rules.list.editTitle', { names })}
              className="shrink-0 cursor-pointer rounded-lg border border-accent/45 px-3.5 py-1.5 text-[13px] text-accent
                         transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('rules.list.edit')}
            </button>
            <button
              type="button"
              onClick={() => onRevert(group)}
              disabled={busy}
              title={t('rules.list.revertTitle', { names })}
              className="shrink-0 cursor-pointer rounded-lg border border-border-input px-3.5 py-1.5 text-[13px]
                         text-text-secondary transition-colors enabled:hover:bg-danger/[0.14]
                         enabled:hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isReverting(group) ? t('rules.list.reverting') : t('rules.list.revert')}
            </button>
          </div>
        );
      })}
    </div>
  );
}
