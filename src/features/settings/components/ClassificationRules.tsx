import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dashboardBookKeys } from '@/features/orderbook/dashboardSnapshot';
import { useExchangeMetadata } from '@/features/orderbook/exchangeMetadata';
import { useExchangeRegistry } from '@/features/orderbook/exchanges';
import { fmtSymbol } from '@/features/orderbook/format';
import { ApiError } from '@/lib/api';
import { useCustomRules, useDefaultRule, useTickers, useWriteRules } from '../queries';
import {
  isDirty,
  openEditor,
  syncBaseline,
  type EditorAction,
  type EditorState,
} from '../ruleEditorState';
import {
  defaultTiersFor,
  isHighLiquidity,
  tiersSignature,
  toEditorRows,
} from '../rulesValidation';
import { buildVenueIndex, groupRules, venueOrder, type RuleGroup, type Venue } from '../ruleVenues';
import { ruleKey, type CustomRule, type RuleTarget, type TierThreshold } from '../schemas';
import { CustomRulesList } from './CustomRulesList';
import { RuleEditor } from './RuleEditor';
import { AccentTag } from './ruleBits';
import { TickerSearch } from './TickerSearch';
import { UpgradeNote, isSubscriptionError } from './UpgradeNote';

/**
 * The Settings → Classification rules pane (design "Dashboard Page Template - Final"). Search a
 * ticker → edit its thresholds on one venue (exchange + market) in the inline `RuleEditor`,
 * optionally copying them to others → Save. "Your custom rules" lists every override, with
 * venues sharing the same thresholds in one row. Backend-persisted conventional CRUD via
 * TanStack Query, unlike Notifications (localStorage).
 *
 * This component owns the editor state and all writes, because the editor and the list both act
 * on them. `open` threads the lazy-fetch gate down so the queries only fire while the pane is
 * visible. For a lapsed user the gated rules request 403s: the list becomes an Upgrade note and
 * the editor still opens on the (ungated) defaults.
 */

const NO_RULES: CustomRule[] = [];

const toTargets = (symbol: string, venues: readonly Venue[]): RuleTarget[] =>
  venues.map(({ exchange, market }) => ({ exchange, market, symbol }));

export function ClassificationRules({ open }: { open: boolean }) {
  const { t } = useTranslation('settings');
  const defaultQuery = useDefaultRule(open);
  const customQuery = useCustomRules(open);
  const tickersQuery = useTickers(open);
  useExchangeMetadata(); // the routed Settings page has no dashboard to keep the registry fresh
  const exchangeIds = useExchangeRegistry((s) => s.ids);
  useExchangeRegistry((s) => s.version); // re-render on label/logo changes

  const saveRules = useWriteRules();
  const revertVenue = useWriteRules();
  const revertGroup = useWriteRules();
  const busy = saveRules.isPending || revertVenue.isPending || revertGroup.isPending;

  const [query, setQuery] = useState('');
  // Symbols on the dashboard when the search was opened; listed while the query is empty.
  const [suggested, setSuggested] = useState<string[]>([]);
  const [infoOpen, setInfoOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const editorRef = useRef<HTMLElement>(null);

  // ── Data ──
  const compare = useMemo(() => venueOrder(exchangeIds), [exchangeIds]);
  const venueIndex = useMemo(
    () => tickersQuery.data && buildVenueIndex(tickersQuery.data.instruments, compare),
    [tickersQuery.data, compare],
  );
  const customRules = customQuery.data ?? NO_RULES;
  const customMap = useMemo(
    () => new Map(customRules.map((r) => [ruleKey(r), r.tiers])),
    [customRules],
  );
  const groups = useMemo(() => groupRules(customRules, compare), [customRules, compare]);
  const defaults = defaultQuery.data;

  const listGated = customQuery.isError && isSubscriptionError(customQuery.error);
  // The editor needs all three answers: without the user's rules it would show defaults as if
  // nothing were customized, and overwrite rules without naming them.
  const failed = [tickersQuery, defaultQuery, customQuery].filter(
    (q) => q.isError && q.data === undefined && !(q === customQuery && listGated),
  );
  const ready = !!venueIndex && !!defaults && (customQuery.data !== undefined || listGated);

  const listedFor = (symbol: string): readonly Venue[] => venueIndex?.get(symbol) ?? [];
  const customTiers = (symbol: string, { exchange, market }: Venue) =>
    customMap.get(ruleKey({ exchange, market, symbol }));
  const tiersFor = (symbol: string, venue: Venue): TierThreshold[] =>
    customTiers(symbol, venue) ?? (defaults ? defaultTiersFor(defaults, venue.exchange, symbol) : []);

  const searchText = query.trim().toUpperCase().replace('/', '');
  const results: [string, Venue[]][] = !venueIndex
    ? []
    : searchText
      ? [...venueIndex].filter(([symbol]) => symbol.includes(searchText)).slice(0, 8)
      : suggested.flatMap((symbol) => {
          const listed = venueIndex.get(symbol);
          return listed ? [[symbol, listed] as [string, Venue[]]] : [];
        });

  /** One row per symbol: its Spot and Futures cards share the ticker's rules editor. */
  const suggestFromDashboard = () =>
    setSuggested([
      ...new Set(dashboardBookKeys().map((key) => key.slice(0, key.lastIndexOf(':')))),
    ]);

  // ── Editor actions ──
  // Follow the saved rule while the editor is open. Set during render (React's pattern for state
  // derived from changing inputs) so outdated numbers are never painted.
  if (editor && defaults) {
    const synced = syncBaseline(editor, tiersFor(editor.symbol, editor.source));
    if (synced !== editor) setEditor(synced);
  }

  const editorUses = (symbol: string, venues: readonly Venue[]): boolean =>
    editor !== null && editor.symbol === symbol && venues.some((v) => v.key === editor.source.key);

  const clearErrors = () => {
    // Only a settled mutation: resetting one in flight would drop its result callback.
    for (const m of [saveRules, revertVenue, revertGroup]) if (m.isError) m.reset();
  };

  const showEditor = () =>
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: 'nearest' }));

  const run = (action: EditorAction) => {
    clearErrors();
    if (action.type === 'close') {
      setEditor(null);
      return;
    }
    if (action.type === 'revert') {
      setEditor((cur) => cur && { ...cur, pending: null });
      revert(revertGroup, action.group.symbol, action.group.venues);
      return;
    }
    const { symbol, venues } = action;
    setEditor(openEditor(symbol, venues, listedFor(symbol), tiersFor(symbol, venues[0])));
    showEditor();
  };

  /**
   * Runs an action that would replace the typed numbers; asks first if they are unsaved.
   * Refused while a write is in flight (the controls are disabled too), so its result or error
   * always lands in the editor it was sent from.
   */
  const request = (action: EditorAction) => {
    if (busy) return;
    setQuery('');
    setSuggested([]); // nothing left to list, which closes the search results
    const replacesTyped =
      action.type !== 'revert' || editorUses(action.group.symbol, action.group.venues);
    if (editor && replacesTyped && isDirty(editor)) {
      setEditor({ ...editor, pending: action });
      showEditor();
    } else {
      run(action);
    }
  };

  /** Opens a ticker on its first custom venue, else its first futures venue. */
  const openTicker = (symbol: string, listed: readonly Venue[]) => {
    const venue =
      listed.find((v) => customTiers(symbol, v)) ??
      listed.find((v) => v.market === 'FUTURES') ??
      listed[0];
    request({ type: 'open', symbol, venues: [venue] });
  };

  const change = (patch: Partial<EditorState>) => {
    clearErrors();
    setEditor((cur) => cur && { ...cur, ...patch, notice: null, pending: null });
  };

  // ── Writes ──
  const save = (tiers: TierThreshold[], venues: Venue[]) => {
    if (!editor || !defaults) return;
    clearErrors();
    const { symbol, source, rows: submitted } = editor;
    // Values equal to a venue's default drop its override instead of storing a copy of it. Defaults
    // differ between exchanges, so one save can store the rule on some venues and drop it on others.
    const signature = tiersSignature(tiers);
    const isDefault = (v: Venue) =>
      tiersSignature(defaultTiersFor(defaults, v.exchange, symbol)) === signature;
    const saved = venues.filter((v) => !isDefault(v));
    const toDefault = venues.filter(isDefault);
    saveRules.mutate(
      { put: { targets: toTargets(symbol, saved), tiers }, reset: toTargets(symbol, toDefault) },
      {
        onSuccess: () =>
          setEditor((cur) => {
            if (!cur || cur.symbol !== symbol || cur.source.key !== source.key) return cur;
            const untouched = cur.rows === submitted; // else keep what was typed meanwhile
            return {
              ...cur,
              rows: untouched ? toEditorRows(tiers) : cur.rows,
              loaded: venues.map((v) => v.key),
              notice: { saved, toDefault },
              pending: untouched ? null : cur.pending,
            };
          }),
      },
    );
  };

  /** Deletes the custom rules of these venues; an editor open on one of them reloads the default. */
  const revert = (mutation: typeof revertVenue, symbol: string, venues: readonly Venue[]) => {
    if (!defaults) return;
    clearErrors();
    const submitted = editor?.rows;
    mutation.mutate(
      { reset: toTargets(symbol, venues) },
      {
        onSuccess: () =>
          setEditor((cur) => {
            if (!cur || cur.symbol !== symbol) return cur;
            // Numbers typed while the request was in flight stay.
            const reload =
              cur.rows === submitted && venues.some((v) => v.key === cur.source.key);
            return {
              ...cur,
              notice: { saved: [], toDefault: venues },
              ...(reload && {
                rows: toEditorRows(defaultTiersFor(defaults, cur.source.exchange, symbol)),
                pending: null,
              }),
            };
          }),
      },
    );
  };

  const isReverting = (group: RuleGroup): boolean => {
    const first = toTargets(group.symbol, group.venues.slice(0, 1))[0];
    return (
      revertGroup.isPending &&
      !!revertGroup.variables?.reset.some((target) => ruleKey(target) === ruleKey(first))
    );
  };

  return (
    <div className="flex flex-col gap-[30px]">
      {/* Intro + search */}
      <section className="flex flex-col gap-[15px]">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <span className="flex items-center gap-[7px]">
              <h3 className="mb-1.5 text-[16px] font-semibold text-text">{t('rules.heading')}</h3>
              <button
                type="button"
                onClick={() => setInfoOpen((v) => !v)}
                title={t('rules.infoTitle')}
                className="mb-[5px] inline-flex h-[18px] w-[18px] flex-none items-center justify-center
                           rounded-full border border-text-strong font-mono text-[12px] font-bold leading-none
                           text-text-strong transition-colors hover:bg-overlay/[0.06]"
              >
                ?
              </button>
            </span>
            {infoOpen && (
              <p className="max-w-[62ch] text-[14px] leading-[1.55] text-text-secondary">
                {t('rules.info')}
              </p>
            )}
          </div>
          <span className="shrink-0 rounded-md border border-accent/45 bg-accent/[0.12] px-2 py-[3px]
                           font-mono text-[11px] tracking-[0.1em] whitespace-nowrap text-accent">
            {t('rules.count', { n: customRules.length })}
          </span>
        </div>

        {/* Search; the results (one row per ticker) float over the content below */}
        <TickerSearch
          query={query}
          onQueryChange={setQuery}
          onOpen={suggestFromDashboard}
          placeholder={t('rules.searchPlaceholder')}
          heading={searchText ? undefined : t('search.onDashboard')}
        >
          {ready &&
            (searchText || results.length > 0) &&
            (results.length > 0 ? (
              results.map(([symbol, listed]) => {
                const customCount = listed.filter((v) => customTiers(symbol, v)).length;
                return (
                  <button
                    key={symbol}
                    type="button"
                    onClick={() => openTicker(symbol, listed)}
                    disabled={busy}
                    title={t('rules.editRules')}
                    className="group flex w-full items-center gap-3 border-b border-border-subtle
                               px-[13px] py-2 text-left transition-colors last:border-b-0 hover:bg-overlay/[0.06]
                               disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <WrenchIcon className="flex-none text-text-muted transition-colors group-enabled:group-hover:text-accent" />
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[13px] tracking-[0.02em] text-text-strong">
                        {fmtSymbol(symbol)}
                      </span>
                      <span className="font-mono text-[11px] text-text-muted">
                        {t('rules.venues', { count: listed.length })}
                      </span>
                      {customCount > 0 && <AccentTag>{t('rules.count', { n: customCount })}</AccentTag>}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-[13px] py-5 text-center font-mono text-[13px] tracking-[0.03em] text-text-dim">
                {t('rules.noMatch', { query: query.trim() })}
              </div>
            ))}
        </TickerSearch>

        {/* Loading / error hints — the input stays usable; results appear when data lands. */}
        {failed.length > 0 ? (
          <p className="font-mono text-[12px] tracking-[0.03em] text-danger">
            {t('rules.loadError')}{' '}
            <button
              type="button"
              onClick={() => failed.forEach((q) => void q.refetch())}
              className="cursor-pointer text-accent underline-offset-2 hover:underline"
            >
              {t('rules.retry')}
            </button>
          </p>
        ) : (
          !ready && (
            <p className="font-mono text-[12px] tracking-[0.03em] text-text-dim">
              {t('rules.loading')}
            </p>
          )
        )}
      </section>

      {/* Inline rule editor */}
      {editor && defaults && (
        <RuleEditor
          ref={editorRef}
          state={editor}
          listed={listedFor(editor.symbol)}
          highLiquidity={isHighLiquidity(defaults, editor.source.exchange, editor.symbol)}
          isCustom={(v) => customTiers(editor.symbol, v) !== undefined}
          tiersFor={(v) => tiersFor(editor.symbol, v)}
          busy={busy}
          saving={saveRules.isPending}
          reverting={revertVenue.isPending}
          error={saveRules.error ?? revertVenue.error}
          onChange={change}
          onSwitchVenue={(v) => request({ type: 'open', symbol: editor.symbol, venues: [v] })}
          onClose={() => request({ type: 'close' })}
          onSave={save}
          onRevert={() => revert(revertVenue, editor.symbol, [editor.source])}
          onKeepEditing={() => setEditor({ ...editor, pending: null })}
          onDiscard={() => editor.pending && run(editor.pending)}
        />
      )}

      <div className="h-px shrink-0 bg-border-subtle" />

      {/* Your custom rules */}
      <section className="flex flex-col gap-[15px]">
        <div>
          <h3 className="mb-1.5 text-[16px] font-semibold text-text">
            {t('rules.yourRules.heading')}
          </h3>
          <p className="max-w-[62ch] text-[14px] leading-[1.55] text-text-secondary">
            {t('rules.yourRules.desc')}
          </p>
        </div>
        {listGated ? (
          <UpgradeNote />
        ) : (
          // Never "no custom rules" before the server has said so.
          customQuery.data && (
            <CustomRulesList
              groups={groups}
              listedVenues={(symbol) => (ready ? listedFor(symbol) : null)}
              busy={busy || !defaults}
              isReverting={isReverting}
              onEdit={(symbol, venues) => request({ type: 'open', symbol, venues })}
              onRevert={(group) => request({ type: 'revert', group })}
            />
          )
        )}
        {revertGroup.isError &&
          (isSubscriptionError(revertGroup.error) ? (
            !listGated && <UpgradeNote />
          ) : (
            <p className="text-[13px] leading-normal text-danger-text">
              {revertGroup.error instanceof ApiError && revertGroup.error.status === 400
                ? revertGroup.error.message
                : t('rules.editor.saveError')}
            </p>
          ))}
      </section>
    </div>
  );
}

/** Leads every search result: picking one opens its rules for editing. */
function WrenchIcon({ className }: { className: string }) {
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
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}
