import { useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtSymbol } from '@/features/orderbook/format';
import { TIER_COLORS } from '@/features/orderbook/tiers';
import { ApiError } from '@/lib/api';
import { useValidationError } from '@/lib/i18n';
import { otherVenues, selectedCopies, type EditorState } from '../ruleEditorState';
import type { Venue } from '../ruleVenues';
import {
  isMaxDistanceValid,
  isMinNotionalValid,
  parseEditorRows,
  tiersSignature,
  validateTiers,
  type EditorRow,
} from '../rulesValidation';
import type { TierThreshold } from '../schemas';
import { ruleSummary } from './CustomRulesList';
import { RuleCopyPanel } from './RuleCopyPanel';
import {
  AccentTag,
  Dropdown,
  DropdownOption,
  ExchangeName,
  MarketTag,
  NeutralTag,
  useVenueText,
} from './ruleBits';
import { UpgradeNote, isSubscriptionError } from './UpgradeNote';

/**
 * Inline classification-rule editor (design "Dashboard Page Template - Final", Settings →
 * Classification rules). The header dropdown picks the ONE venue being edited, the left panel
 * holds its four tiers (T4→T1), the right one (`RuleCopyPanel`) the venues that get the same
 * numbers, and the footer says what saving will do.
 *
 * State and mutations live in the parent (`ClassificationRules`), because the custom-rules list
 * below the editor opens, reverts and guards the same state.
 */

interface RuleEditorProps {
  ref: Ref<HTMLElement>;
  state: EditorState;
  /** Venues that list this ticker. */
  listed: readonly Venue[];
  highLiquidity: boolean;
  isCustom: (v: Venue) => boolean;
  /** The thresholds a venue has now: its custom rule, else the default. */
  tiersFor: (v: Venue) => TierThreshold[];
  /** A write is in flight (from the editor or the list). */
  busy: boolean;
  saving: boolean;
  reverting: boolean;
  error: unknown;
  onChange: (patch: Partial<Pick<EditorState, 'rows' | 'copyRows' | 'copyAll'>>) => void;
  onSwitchVenue: (v: Venue) => void;
  onClose: () => void;
  onSave: (tiers: TierThreshold[], targets: Venue[]) => void;
  onRevert: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

const TIER_GRID = 'grid grid-cols-[40px_minmax(0,1fr)_minmax(0,0.7fr)] gap-2.5';
const SECONDARY_BUTTON =
  'cursor-pointer rounded-lg border px-4 py-2 text-[14px] transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const INPUT =
  'box-border w-full rounded-lg border bg-bg py-[9px] font-mono text-[13px] tracking-[0.02em] text-text-strong outline-none focus:border-accent';

export function RuleEditor({
  ref,
  state,
  listed,
  highLiquidity,
  isCustom,
  tiersFor,
  busy,
  saving,
  reverting,
  error,
  onChange,
  onSwitchVenue,
  onClose,
  onSave,
  onRevert,
  onKeepEditing,
  onDiscard,
}: RuleEditorProps) {
  const { t } = useTranslation('settings');
  const resolveValidation = useValidationError();
  const venueText = useVenueText();
  const [venueMenuOpen, setVenueMenuOpen] = useState(false);

  const { symbol, source, rows, loaded, notice, pending } = state;
  const sourceName = venueText.name(source);
  const sourceCustom = isCustom(source);

  // ── What a save would do ──
  const draft = parseEditorRows(rows);
  const draftSignature = tiersSignature(draft);
  const savedSignature = (v: Venue) => tiersSignature(tiersFor(v));
  const differs = (v: Venue) => savedSignature(v) !== draftSignature;
  const copies = selectedCopies(state, listed);
  const targets = [source, ...copies];
  const validationKey = validateTiers(draft);
  const canSave = validationKey === null && targets.some(differs);
  // Custom rules that will be lost. A copy sharing the edited venue's saved rule isn't one: the
  // two just move together.
  const replaced = copies.filter(
    (v) => isCustom(v) && differs(v) && savedSignature(v) !== savedSignature(source),
  );
  // Venues of the opened rule that were taken off the copy list: saving leaves them alone.
  const kept = listed.filter(
    (v) => loaded.includes(v.key) && isCustom(v) && !targets.some((target) => target.key === v.key),
  );

  const setRow = (i: number, patch: Partial<EditorRow>) =>
    onChange({ rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const upgradeRequired = isSubscriptionError(error);

  /** Footer lines, in order. The overwrite warning is never hidden by a result line. */
  const status = ((): { text: string; className: string }[] => {
    if (pending) {
      return [
        { text: t('rules.editor.unsaved', { venue: sourceName }), className: 'text-warning-text' },
      ];
    }
    if (validationKey) {
      return [{ text: resolveValidation(validationKey) ?? '', className: 'text-danger-text' }];
    }
    const lines: { text: string; className: string }[] = [];
    if (error && !upgradeRequired) {
      // A 400's message is the backend's user-safe validation envelope (§6.5); shown verbatim.
      const text =
        error instanceof ApiError && error.status === 400
          ? error.message
          : t('rules.editor.saveError');
      lines.push({ text, className: 'text-danger-text' });
    } else if (notice) {
      const values = (venues: readonly Venue[]) => ({
        count: venues.length,
        names: venueText.names(venues),
      });
      if (notice.saved.length > 0) {
        lines.push({
          text: t('rules.editor.saved', values(notice.saved)),
          className: 'text-bid',
        });
      }
      if (notice.toDefault.length > 0) {
        lines.push({
          text: t('rules.editor.nowDefault', values(notice.toDefault)),
          className: 'text-bid',
        });
      }
    }
    if (replaced.length > 0) {
      lines.push({
        text:
          replaced.length > 3
            ? t('rules.editor.replacesMany', { count: replaced.length })
            : t('rules.editor.replaces', {
                count: replaced.length,
                names: venueText.names(replaced),
              }),
        className: 'text-warning-text',
      });
    }
    if (kept.length > 0) {
      lines.push({
        text: t('rules.editor.keeps', { count: kept.length, names: venueText.names(kept) }),
        className: 'text-text-secondary',
      });
    }
    return lines;
  })();

  return (
    <section
      ref={ref}
      aria-label={t('rules.editor.aria', { symbol: fmtSymbol(symbol) })}
      // The scroll margin clears the sticky tab bar on the routed Settings page.
      className="scroll-mt-[60px] scroll-mb-4 rounded-[10px] border border-border-input bg-raised"
    >
      {/* Header. Below `sm` the venue menu is anchored to it rather than to the trigger, so it fits. */}
      <div className="relative flex flex-wrap items-center gap-2.5 border-b border-border-subtle px-4 py-[13px]">
        <span className="font-mono text-[16px] font-medium tracking-[0.02em] text-text">
          {fmtSymbol(symbol)}
        </span>
        <Dropdown
          open={venueMenuOpen}
          onOpen={() => setVenueMenuOpen(true)}
          onClose={() => setVenueMenuOpen(false)}
          label={t('rules.editor.changeVenue', { venue: sourceName })}
          disabled={busy}
          wrapperClassName="flex-none sm:relative sm:ml-1.5"
          triggerClassName="flex h-[35px] min-w-[176px] cursor-pointer items-center gap-2 rounded-lg border
                            border-accent bg-accent/10 pr-[9px] pl-2.5 text-left text-[14px] font-medium
                            text-text-strong transition-colors hover:bg-accent/[0.18]
                            disabled:cursor-not-allowed disabled:opacity-50"
          menuClassName="left-4 max-h-[268px] w-[250px] sm:left-0"
          trigger={
            <>
              <ExchangeName id={source.exchange} />
              <MarketTag market={source.market} />
            </>
          }
        >
          {listed.map((v) => (
            <DropdownOption
              key={v.key}
              selected={v.key === source.key}
              onPick={() => {
                setVenueMenuOpen(false);
                if (v.key !== source.key) onSwitchVenue(v);
              }}
            >
              <ExchangeName id={v.exchange} />
              <MarketTag market={v.market} />
              <span className="flex-1" />
              {isCustom(v) && <AccentTag>{t('rules.custom')}</AccentTag>}
            </DropdownOption>
          ))}
        </Dropdown>
        <div className="flex-1" />
        <span className="font-mono text-[12px] tracking-[0.02em] text-text-muted">
          {t('rules.editor.coverage', { n: listed.filter(isCustom).length, total: listed.length })}
        </span>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          title={t('rules.editor.close')}
          aria-label={t('rules.editor.close')}
          className="inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-lg border
                     border-border-input text-[14px] leading-none text-text-secondary transition-colors
                     hover:bg-overlay/5 hover:text-text-strong disabled:cursor-not-allowed disabled:opacity-50"
        >
          ×
        </button>
      </div>

      {/* The 1px gap over a border-colored background draws the divider between the panels, in
          whichever direction they are laid out (side by side, or wrapped when narrow). */}
      <div className="flex flex-wrap gap-px bg-border-subtle">
        {/* Thresholds of the venue being edited */}
        <div className="flex min-w-0 flex-[1.4_1_380px] flex-col gap-2 bg-raised px-4 pt-3.5 pb-4">
          <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="text-[14px] font-semibold text-text">
              {t('rules.editor.thresholds', { venue: sourceName })}
            </h4>
            {sourceCustom ? (
              <AccentTag>{t('rules.custom')}</AccentTag>
            ) : (
              <NeutralTag>
                {t(highLiquidity ? 'rules.editor.source.highLiq' : 'rules.editor.source.default')}
              </NeutralTag>
            )}
          </div>
          <div className={`${TIER_GRID} pt-[3px] font-mono text-[11px] tracking-[0.1em] text-text-muted`}>
            <span>{t('rules.editor.col.tier')}</span>
            <span>{t('rules.editor.col.minNotional')}</span>
            <span>{t('rules.editor.col.maxDistance')}</span>
          </div>
          {rows.map((row, i) => (
            <div key={row.tier} className={`${TIER_GRID} items-center`}>
              <span className="flex items-center gap-2">
                <span
                  className="h-[9px] w-[9px] flex-none rounded-full"
                  style={{ background: TIER_COLORS[row.tier] ?? 'var(--color-text-dim)' }}
                />
                <span className="font-mono text-[14px] tracking-[0.04em] text-text-strong">
                  T{row.tier}
                </span>
              </span>
              <span className="relative flex items-center">
                <span className="pointer-events-none absolute left-3 font-mono text-[13px] text-text-dim">
                  $
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={t('rules.editor.minNotionalAria', { tier: row.tier })}
                  value={row.minNotional}
                  onChange={(e) => setRow(i, { minNotional: e.target.value })}
                  className={`${INPUT} pr-3 pl-[26px] ${
                    isMinNotionalValid(draft[i].minNotional) ? 'border-border-input' : 'border-danger'
                  }`}
                />
              </span>
              <span className="relative flex items-center">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={t('rules.editor.maxDistanceAria', { tier: row.tier })}
                  value={row.maxDistancePct}
                  onChange={(e) => setRow(i, { maxDistancePct: e.target.value })}
                  className={`${INPUT} pr-[30px] pl-3 ${
                    isMaxDistanceValid(draft[i].maxDistance) ? 'border-border-input' : 'border-danger'
                  }`}
                />
                <span className="pointer-events-none absolute right-3 font-mono text-[13px] text-text-dim">
                  %
                </span>
              </span>
            </div>
          ))}
        </div>

        {/* Hidden when the ticker has no other venue; the thresholds then take the full width.
            Remounted per book, so a half-open "Add exchange" row never carries over. */}
        {otherVenues(listed, source).length > 0 && (
          <RuleCopyPanel
            key={`${symbol}|${source.key}`}
            state={state}
            listed={listed}
            selectedCount={copies.length}
            isCustom={isCustom}
            rangeOf={(v) => ruleSummary(tiersFor(v))}
            onChange={onChange}
          />
        )}
      </div>

      {upgradeRequired && (
        <div className="border-t border-border-subtle px-4 pt-3">
          <UpgradeNote />
        </div>
      )}

      {/* Footer: what will happen, then the actions */}
      <div
        className={`flex min-h-[60px] flex-wrap items-center justify-end gap-2.5 px-4 py-3 ${
          upgradeRequired ? '' : 'border-t border-border-subtle'
        }`}
      >
        <div role="status" className="flex-[1_1_220px] text-[13px] leading-normal">
          {status.map((line) => (
            <p key={line.text} className={line.className}>
              {line.text}
            </p>
          ))}
        </div>
        {pending ? (
          <>
            <button
              type="button"
              onClick={onKeepEditing}
              className={`${SECONDARY_BUTTON} border-border-input text-text-secondary hover:bg-overlay/5`}
            >
              {t('rules.editor.keepEditing')}
            </button>
            <button
              type="button"
              onClick={onDiscard}
              disabled={busy}
              className={`${SECONDARY_BUTTON} border-danger/45 text-danger hover:bg-danger/10`}
            >
              {t('rules.editor.discard')}
            </button>
          </>
        ) : (
          <>
            {sourceCustom && (
              <button
                type="button"
                onClick={onRevert}
                disabled={busy}
                className={`${SECONDARY_BUTTON} border-danger/45 text-danger hover:bg-danger/10`}
              >
                {reverting ? t('rules.editor.reverting') : t('rules.editor.revert')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSave(draft, targets)}
              disabled={busy || !canSave}
              className="cursor-pointer rounded-lg bg-accent px-[18px] py-[9px] text-[14px] font-medium text-accent-ink
                         transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? t('rules.editor.saving')
                : targets.length > 1
                  ? t('rules.editor.saveTo', { count: targets.length })
                  : t('rules.editor.save')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
