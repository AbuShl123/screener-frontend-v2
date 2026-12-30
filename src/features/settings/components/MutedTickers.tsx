import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dashboardBookKeys } from '@/features/orderbook/dashboardSnapshot';
import { fmtSymbol } from '@/features/orderbook/format';
import { type BookKey, type Market } from '@/features/orderbook/types';
import { useNotificationSettingsStore } from '../notificationSettingsStore';
import { useTickers } from '../queries';
import { buildTickerPool, type PoolEntry } from '../tickerPool';
import { MarketTag } from './ruleBits';
import { TickerSearch } from './TickerSearch';

const toEntry = (key: BookKey): PoolEntry => {
  const [symbol, market] = key.split(':') as [string, Market];
  return { key, symbol, market };
};

/**
 * The Muted-tickers block (design template Settings → Notifications): search → results →
 * muted chips. A muted `(symbol, market)` book never produces notifications — the filter
 * runs at the push boundary in `feedClient.flush()`.
 *
 * The picker is driven by the live active-ticker list from `GET /api/tickers` (via
 * `useTickers`, fetched only while the modal is open). Muting is opt-in, so a failed
 * fetch degrades gracefully — existing mutes still render and can be removed.
 */
export function MutedTickers({ open }: { open: boolean }) {
  const { t } = useTranslation('settings');
  const muted = useNotificationSettingsStore((s) => s.muted);
  const mute = useNotificationSettingsStore((s) => s.mute);
  const unmute = useNotificationSettingsStore((s) => s.unmute);

  const tickersQuery = useTickers(open);
  const [query, setQuery] = useState('');
  // Books on the dashboard when the search was opened; listed while the query is empty.
  const [suggested, setSuggested] = useState<BookKey[]>([]);

  // Ticker pool: one entry per tracked (symbol, market) pair, de-duplicated across exchanges.
  const pool = useMemo(() => buildTickerPool(tickersQuery.data?.instruments), [tickersQuery.data]);

  const trimmed = query.trim().toUpperCase();
  const mutedSet = useMemo(() => new Set(muted), [muted]);
  // Muted books stay listed: their speaker icon is struck through, and a click unmutes.
  const results = trimmed
    ? pool.filter((e) => e.symbol.includes(trimmed)).slice(0, 8)
    : suggested.map(toEntry);

  return (
    <section className="flex flex-col gap-[15px]">
      {/* Wraps the count under the description only when they don't fit side by side. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <h3 className="mb-1.5 text-[16px] font-semibold text-text">
            {t('notifications.muted.heading')}
          </h3>
          <p className="max-w-[54ch] text-[14px] leading-[1.55] text-text-secondary">
            {t('notifications.muted.desc')}
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] tracking-[0.1em] whitespace-nowrap text-text-muted">
          {t('notifications.muted.count', { n: muted.length })}
        </span>
      </div>

      {/* Search; the results float over the content below. They stay open after a mute, so
          several tickers can be muted in a row. */}
      <TickerSearch
        query={query}
        onQueryChange={setQuery}
        onOpen={() => setSuggested(dashboardBookKeys())}
        placeholder={t('notifications.muted.searchPlaceholder')}
        heading={trimmed ? undefined : t('search.onDashboard')}
      >
        {(trimmed || results.length > 0) &&
          (results.length > 0 ? (
            results.map((e) => {
              const isMuted = mutedSet.has(e.key);
              return (
                <button
                  key={e.key}
                  type="button"
                  aria-pressed={isMuted}
                  onClick={() => (isMuted ? unmute(e.key) : mute(e.key))}
                  title={t(isMuted ? 'notifications.muted.unmute' : 'notifications.muted.mute')}
                  className="group flex w-full cursor-pointer items-center gap-3 border-b border-border-subtle
                             px-[13px] py-2 text-left transition-colors last:border-b-0 hover:bg-overlay/[0.06]"
                >
                  <SpeakerIcon
                    muted={isMuted}
                    className={`flex-none transition-colors ${
                      isMuted ? 'text-danger' : 'text-text-muted group-hover:text-accent'
                    }`}
                  />
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`font-mono text-[13px] tracking-[0.02em] ${
                        isMuted ? 'text-text-muted' : 'text-text-strong'
                      }`}
                    >
                      {fmtSymbol(e.symbol)}
                    </span>
                    <MarketTag market={e.market} />
                  </span>
                </button>
              );
            })
          ) : (
            <div className="px-[13px] py-5 text-center font-mono text-[13px] tracking-[0.03em] text-text-dim">
              {t('notifications.muted.noMatch', { query: query.trim() })}
            </div>
          ))}
      </TickerSearch>

      {/* Loading / error hints — the input stays usable; results appear when data lands. */}
      {tickersQuery.isLoading && (
        <p className="font-mono text-[12px] tracking-[0.03em] text-text-dim">
          {t('notifications.muted.loading')}
        </p>
      )}
      {tickersQuery.isError && (
        <p className="font-mono text-[12px] tracking-[0.03em] text-danger">
          {t('notifications.muted.loadError')}
        </p>
      )}

      {/* Muted list */}
      {muted.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {muted.map((key) => {
            const { symbol, market } = toEntry(key);
            return (
              <span
                key={key}
                className="inline-flex items-center gap-2 rounded-full border border-border-input
                           bg-raised py-1.5 pr-2 pl-3"
              >
                <span className="font-mono text-[13px] tracking-[0.02em] text-text-strong">
                  {fmtSymbol(symbol)}
                </span>
                <MarketTag market={market} />
                <button
                  type="button"
                  onClick={() => unmute(key)}
                  title={t('notifications.muted.unmute')}
                  className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full
                             bg-overlay/[0.06] text-[13px] leading-none text-text-muted transition-colors
                             hover:bg-danger/20 hover:text-danger"
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[10px] border border-dashed border-border-input px-[13px] py-4
                        text-center font-mono text-[13px] tracking-[0.03em] text-text-dim">
          {t('notifications.muted.empty')}
        </div>
      )}
    </section>
  );
}

/** Leads every search result: a speaker, struck through while the ticker is muted. */
function SpeakerIcon({ muted, className }: { muted: boolean; className: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {muted ? (
        <>
          <path d="M16 9a5 5 0 0 1 .95 2.293" />
          <path d="M19.364 5.636a9 9 0 0 1 1.889 9.96" />
          <path d="m2 2 20 20" />
          <path d="m7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11" />
          <path d="M9.828 4.172A.686.686 0 0 1 11 4.657v.686" />
        </>
      ) : (
        <>
          <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
          <path d="M16 9a5 5 0 0 1 0 6" />
          <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
        </>
      )}
    </svg>
  );
}
