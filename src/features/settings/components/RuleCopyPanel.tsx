import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { exchangeMeta, useExchangeRegistry, type Exchange } from '@/features/orderbook/exchanges';
import { fmtSymbol } from '@/features/orderbook/format';
import { MARKETS, type Market } from '@/features/orderbook/types';
import {
  marketsToTick,
  otherVenues,
  toggleMarket,
  type CopyRow,
  type EditorState,
} from '../ruleEditorState';
import { toVenue, type Venue } from '../ruleVenues';
import { AccentTag, Dropdown, DropdownOption, ExchangeName, MarketTag, useVenueText } from './ruleBits';

/**
 * The editor's right panel, "Copy to…": which other venues get the same thresholds on save.
 * Optional and empty by default. One row per exchange with a Spot and a Futures checkbox; the
 * venue being edited shows "Editing" instead of one. Nothing here writes to the server, and
 * removing a row only leaves that exchange out of the next save. The editor doesn't render the
 * panel for a ticker with no other venue.
 */

const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_68px_68px_26px] items-center gap-1.5';

interface RuleCopyPanelProps {
  state: EditorState;
  listed: readonly Venue[];
  /** How many venues are currently selected to copy to. */
  selectedCount: number;
  isCustom: (v: Venue) => boolean;
  /** Compact summary of the thresholds a venue has now. */
  rangeOf: (v: Venue) => string;
  onChange: (patch: Partial<Pick<EditorState, 'copyRows' | 'copyAll'>>) => void;
}

export function RuleCopyPanel({
  state,
  listed,
  selectedCount,
  isCustom,
  rangeOf,
  onChange,
}: RuleCopyPanelProps) {
  const { t } = useTranslation('settings');
  const venueText = useVenueText();
  const registryIds = useExchangeRegistry((s) => s.ids);
  // Open exchange menu: a row index, or `rows.length` for the row being added.
  const [menu, setMenu] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);

  const { source, copyRows: rows, copyAll } = state;
  const others = otherVenues(listed, source);
  const copyable = new Set(others.map((v) => v.exchange));
  const free = [...copyable].filter((id) => !rows.some((r) => r.exchange === id));
  // Every exchange, plus any the ticker list has but the registry doesn't (yet).
  const allExchanges = [...new Set([...registryIds, ...listed.map((v) => v.exchange)])];

  const allText = `${t('rules.copy.exchanges', { count: copyable.size })}, ${t('rules.venues', {
    count: others.length,
  })}`;

  const closeMenu = () => {
    if (!adding) return setMenu(null);
    // Cancelling the new row brings the "Add exchange" button back; return focus to it, unless
    // the cancelling click already put it elsewhere (e.g. in a threshold field).
    flushSync(() => {
      setAdding(false);
      setMenu(null);
    });
    if (document.activeElement === document.body) addRef.current?.focus({ preventScroll: true });
  };

  const pickExchange = (index: number, exchange: Exchange) => {
    setAdding(false);
    setMenu(null);
    if (rows[index]?.exchange === exchange) return;
    const picked: CopyRow = {
      exchange,
      markets: marketsToTick(exchange, others, source, rows.filter((_, i) => i !== index)),
    };
    onChange({
      copyRows: index < rows.length ? rows.map((r, i) => (i === index ? picked : r)) : [...rows, picked],
    });
  };

  // Exchanges no other row uses. Ones that don't list the ticker are shown disabled; an exchange
  // whose only venue is the one being edited is left out.
  const renderOptions = (index: number) => {
    const current = rows[index]?.exchange;
    return allExchanges
      .filter(
        (id) => id === current || free.includes(id) || !listed.some((v) => v.exchange === id),
      )
      .map((id) => {
        const disabled = !copyable.has(id);
        return (
          <DropdownOption
            key={id}
            selected={id === current}
            disabled={disabled}
            onPick={() => pickExchange(index, id)}
          >
            <ExchangeName id={id} className="min-w-0 flex-1" />
            {others.some((v) => v.exchange === id && isCustom(v)) && (
              <AccentTag>{t('rules.custom')}</AccentTag>
            )}
            {disabled && (
              <span className="flex-none text-[12px] text-text-muted">{t('rules.notListed')}</span>
            )}
          </DropdownOption>
        );
      });
  };

  const renderCell = (row: CopyRow, index: number, market: Market) => {
    const venue = toVenue(row.exchange, market);
    const name = venueText.name(venue);
    if (venue.key === source.key) {
      return (
        <CellText key={market} accent title={t('rules.copy.editingTitle', { venue: name })}>
          {t('rules.copy.editing')}
        </CellText>
      );
    }
    if (!others.some((v) => v.key === venue.key)) {
      const hasMarket =
        !registryIds.includes(row.exchange) || exchangeMeta(row.exchange).markets.includes(market);
      return hasMarket ? (
        <CellText
          key={market}
          title={t('rules.copy.notListedTitle', { symbol: fmtSymbol(state.symbol), venue: name })}
        >
          {t('rules.notListed')}
        </CellText>
      ) : (
        <CellText
          key={market}
          title={t(`rules.copy.noMarketTitle.${market}`, {
            exchange: exchangeMeta(row.exchange).label,
          })}
        >
          {t(`rules.copy.noMarket.${market}`)}
        </CellText>
      );
    }
    const checked = row.markets.includes(market);
    return (
      <button
        key={market}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={`${name}, ${t(isCustom(venue) ? 'rules.copy.customRule' : 'rules.copy.defaultRule')}`}
        title={t('rules.copy.now', { venue: name, range: rangeOf(venue) })}
        onClick={() =>
          onChange({ copyRows: rows.map((r, i) => (i === index ? toggleMarket(r, market) : r)) })
        }
        className="flex h-[35px] w-full cursor-pointer items-center justify-center rounded-lg
                   transition-colors hover:bg-overlay/[0.06]"
      >
        <span
          aria-hidden="true"
          className={`inline-flex size-4 items-center justify-center rounded border text-accent-ink ${
            checked ? 'border-accent bg-accent' : 'border-text-muted bg-transparent'
          }`}
        >
          {checked && (
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 12.5l5.5 5.5L20 6.5" />
            </svg>
          )}
        </span>
      </button>
    );
  };

  // Keyed by index on purpose: the row being added keeps its element (and focus) once picked.
  const shownRows: (CopyRow | null)[] = adding ? [...rows, null] : [...rows];

  return (
    <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 bg-raised px-4 pt-3.5 pb-4">
      <h4 className="flex min-h-5 items-center text-[14px] font-semibold text-text">
        {t('rules.copy.heading')}
      </h4>

      {copyAll ? (
        <div
          className="flex min-h-[52px] items-center gap-3 rounded-lg border border-accent bg-accent/10
                     px-3 py-2"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[14px] font-medium text-text-strong">{t('rules.copy.all')}</span>
            <span className="font-mono text-[12px] text-text-secondary">{allText}</span>
          </span>
          <button
            type="button"
            onClick={() => onChange({ copyAll: false })}
            className="flex-none cursor-pointer rounded-lg px-2 py-1.5 text-[13px] text-accent
                       transition-colors hover:bg-accent/[0.12]"
          >
            {t('rules.copy.choose')}
          </button>
        </div>
      ) : (
        <>
          {shownRows.length > 0 ? (
            <div className={`${ROW_GRID} min-h-5`}>
              <span className="font-mono text-[11px] tracking-[0.1em] text-text-muted">
                {t('rules.copy.exchangeCol')}
              </span>
              {MARKETS.map((m) => (
                <span key={m} className="flex justify-center">
                  <MarketTag market={m} />
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[13px] leading-normal text-text-secondary">
              {t('rules.copy.hint', { venue: venueText.name(source) })}
            </p>
          )}

          {shownRows.map((row, i) => {
            const label = row && exchangeMeta(row.exchange).label;
            const open = menu === i;
            const removeLabel = label
              ? t('rules.copy.remove', { exchange: label })
              : t('rules.copy.cancel');
            return (
              <div key={i} className={ROW_GRID}>
                <Dropdown
                  open={open}
                  onOpen={() => setMenu(i)}
                  onClose={closeMenu}
                  label={
                    label ? t('rules.copy.change', { exchange: label }) : t('rules.copy.chooseAria')
                  }
                  wrapperClassName="relative min-w-0"
                  triggerClassName={`flex h-[35px] w-full cursor-pointer items-center gap-2 rounded-lg border bg-bg
                                     pr-[9px] pl-2.5 text-left text-[14px] transition-colors ${
                                       open ? 'border-accent' : 'border-border-input hover:border-text-muted'
                                     } ${row ? 'text-text-strong' : 'text-text-muted'}`}
                  menuClassName="left-0 max-h-[232px] w-[230px]"
                  trigger={
                    row ? (
                      <ExchangeName id={row.exchange} className="min-w-0 flex-1" />
                    ) : (
                      <span className="min-w-0 flex-1 truncate">{t('rules.copy.choosePlaceholder')}</span>
                    )
                  }
                >
                  {open && renderOptions(i)}
                </Dropdown>
                {MARKETS.map((m) => (row ? renderCell(row, i, m) : <span key={m} />))}
                <button
                  type="button"
                  title={removeLabel}
                  aria-label={removeLabel}
                  onClick={
                    row
                      ? () => onChange({ copyRows: rows.filter((_, j) => j !== i) })
                      : closeMenu
                  }
                  className="inline-flex size-[26px] cursor-pointer items-center justify-center rounded-lg
                             text-[16px] leading-none text-text-muted transition-colors
                             hover:bg-danger/[0.16] hover:text-danger"
                >
                  ×
                </button>
              </div>
            );
          })}

          <div className="mt-1 flex flex-wrap items-center gap-2">
            {free.length > 0 && !adding && (
              <button
                ref={addRef}
                type="button"
                onClick={() => {
                  setAdding(true);
                  setMenu(rows.length);
                }}
                className="cursor-pointer rounded-lg border border-accent/45 px-[13px] py-[7px] text-[13px]
                           text-accent transition-colors hover:bg-accent/10"
              >
                {t('rules.copy.add')}
              </button>
            )}
            {selectedCount < others.length && (
              <button
                type="button"
                title={allText}
                onClick={() => {
                  setAdding(false);
                  setMenu(null);
                  onChange({ copyAll: true });
                }}
                className="cursor-pointer rounded-lg border border-border-input px-[13px] py-[7px] text-[13px]
                           text-text-secondary transition-colors hover:bg-overlay/5 hover:text-text-strong"
              >
                {t('rules.copy.toAll')}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function CellText({
  accent = false,
  title,
  children,
}: {
  accent?: boolean;
  title: string;
  children: string;
}) {
  return (
    <span
      title={title}
      className={`flex h-[35px] items-center justify-center text-center text-[13px] leading-tight ${
        accent ? 'text-accent' : 'text-text-muted'
      }`}
    >
      {children}
    </span>
  );
}
