import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DepthList, SpikeList, TradeList } from '@/features/orderbook/components/AlertLists';
import { ClusterLadder } from '@/features/orderbook/components/ClusterLadder';
import { ClusterList } from '@/features/orderbook/components/ClusterList';
import { NotificationPanes } from '@/features/orderbook/components/NotificationPanes';
import {
  isTabActive,
  type NotificationTab,
  type PaneLayout,
  type PaneZone,
} from '@/features/orderbook/notifications/paneLayout';
import type { ActiveCluster } from '@/features/orderbook/types';
import type { SizeMode } from '@/features/orderbook/pages/DashboardPage';
import { useClusterStore } from '@/stores/clusterStore';
import { useNotificationStore } from '@/stores/notificationStore';
import { useSpikeStore } from '@/stores/spikeStore';
import { useTradeStore } from '@/stores/tradeStore';

/**
 * Panel width in px. Single source for both the panel's own width and the right padding
 * `DashboardPage` opens up on the header and `<main>`, so they stay in sync. The template exposed a
 * 280–460 runtime knob; the app fixes it at the template default — no runtime knob needed.
 */
export const PANEL_WIDTH = 340;

interface NotificationPanelProps {
  open: boolean;
  /** Owned by `DashboardPage`, because each handle opens the panel on its tab. */
  layout: PaneLayout;
  onOpenTab: (tab: NotificationTab) => void;
  onMoveTab: (tab: NotificationTab, to: PaneZone) => void;
  sizeMode: SizeMode;
  onClose: () => void;
}

/**
 * The collapsible notifications rail (design template "Dashboard Page Template - Final").
 * Always mounted and moved off-screen via `transform`, so the list isn't rebuilt on every
 * toggle. Opens and closes at once, on purpose: animating it along with the grid it pushes
 * re-laid out every card on each frame. This is conventional UI (CLAUDE.md), so plain React
 * state is correct — the search state is not on the real-time hot path.
 *
 * Four alert types: order book (depth) notifications, large trades, active clusters and price /
 * volume spikes, as tabs in one pane or split over two (`NotificationPanes`). The search is
 * shared by both panes; each pane has its own Clear button. A pane's active tab is always read
 * (its arrivals are on screen), so only inactive tabs show an unread badge.
 *
 * The lists and tab bars subscribe to the stores themselves (never via `DashboardPage`, which
 * would re-render the grid on every push — plan §8a).
 */
export const NotificationPanel = memo(function NotificationPanel({
  open,
  layout,
  onOpenTab,
  onMoveTab,
  sizeMode,
  onClose,
}: NotificationPanelProps) {
  const { t } = useTranslation('orderbook');
  const [query, setQuery] = useState('');
  // The cluster whose ladder replaces the clusters list, as it was when opened.
  const [openCluster, setOpenCluster] = useState<ActiveCluster | null>(null);
  const closeLadder = useCallback(() => setOpenCluster(null), []);
  const setDepthViewing = useNotificationStore((s) => s.setViewing);
  const setTradesViewing = useTradeStore((s) => s.setViewing);
  const setClustersViewing = useClusterStore((s) => s.setViewing);
  const setSpikesViewing = useSpikeStore((s) => s.setViewing);

  // Tell each store whether its stream is on screen. Entering marks it read, and while it stays
  // on screen the store doesn't count arrivals as unread, so an active tab's count stays 0
  // (no per-push effect, no flash of a non-zero badge). Unmount → none is viewed.
  useEffect(() => {
    setDepthViewing(open && isTabActive(layout, 'depth'));
    setTradesViewing(open && isTabActive(layout, 'trades'));
    setSpikesViewing(open && isTabActive(layout, 'spikes'));
    // An open ladder hides the list, so clusters appearing meanwhile do count as unread.
    setClustersViewing(open && isTabActive(layout, 'clusters') && openCluster === null);
  }, [
    open,
    layout,
    openCluster,
    setDepthViewing,
    setTradesViewing,
    setSpikesViewing,
    setClustersViewing,
  ]);
  useEffect(
    () => () => {
      setDepthViewing(false);
      setTradesViewing(false);
      setSpikesViewing(false);
      setClustersViewing(false);
    },
    [setDepthViewing, setTradesViewing, setSpikesViewing, setClustersViewing],
  );

  const handleTabClick = (tab: NotificationTab) => {
    // Clicking the active clusters tab returns from the ladder to the list.
    if (tab === 'clusters' && isTabActive(layout, 'clusters')) closeLadder();
    onOpenTab(tab);
  };
  const handleMoveTab = (tab: NotificationTab, to: PaneZone) => {
    // A move can remount the ladder, which would lose track of the cluster it follows.
    closeLadder();
    onMoveTab(tab, to);
  };

  const isLadder = (tab: NotificationTab) => tab === 'clusters' && openCluster !== null;
  // The ladder has nothing to search.
  const showSearch =
    !isLadder(layout.top.active) || (layout.bottom !== null && !isLadder(layout.bottom.active));

  const renderTab = (tab: NotificationTab) => {
    if (tab === 'clusters' && openCluster) {
      return (
        <ClusterLadder
          key={openCluster.cluster.id}
          initial={openCluster}
          sizeMode={sizeMode}
          onBack={closeLadder}
        />
      );
    }
    return (
      <div className="scrollbar-slim flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-[14px]">
        {tab === 'depth' && <DepthList query={query} sizeMode={sizeMode} />}
        {tab === 'trades' && <TradeList query={query} sizeMode={sizeMode} />}
        {tab === 'clusters' && (
          <ClusterList query={query} sizeMode={sizeMode} onOpen={setOpenCluster} />
        )}
        {tab === 'spikes' && <SpikeList query={query} />}
      </div>
    );
  };

  return (
    <aside
      aria-label={t('panel.title')}
      // From `lg` up it takes the full height and pushes the header aside with the grid. Below, it
      // overlays the grid but starts under the header, whose controls would otherwise be covered.
      className="fixed top-[var(--header-h)] lg:top-0 right-0 bottom-0 z-50 flex flex-col border-l border-border
                 bg-surface shadow-[var(--shadow-card)]"
      style={{
        // Never wider than the viewport: on a phone-width window the panel overlays the grid.
        width: `min(${PANEL_WIDTH}px, 100vw)`,
        // `+ 40px` overshoot fully hides the box shadow when closed.
        transform: open ? 'translateX(0)' : 'translateX(calc(100% + 40px))',
      }}
    >
      {/* Header */}
      <div className="flex flex-none items-center justify-between gap-3 border-b border-border px-[18px] h-[60px]">
        <span className="text-[15px] font-semibold text-text">{t('panel.title')}</span>
        <button
          type="button"
          onClick={onClose}
          title={t('panel.collapse')}
          aria-label={t('panel.collapseAria')}
          className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg
                     border border-border-input text-[16px] leading-none text-text-secondary
                     transition-colors hover:bg-overlay/5 hover:text-text-strong"
        >
          ×
        </button>
      </div>

      {/* Search (shared by all tabs) */}
      {showSearch && (
        <div className="flex-none border-b border-border-subtle px-[14px] py-3">
          <div className="relative flex items-center">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="pointer-events-none absolute left-[11px] text-text-dim"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('panel.searchPlaceholder')}
              className="w-full rounded-lg border border-border-input bg-input py-[9px] pr-3 pl-8
                         font-mono text-[12px] tracking-[0.02em] text-text outline-none
                         focus:border-accent"
            />
          </div>
        </div>
      )}

      <NotificationPanes
        layout={layout}
        onTabClick={handleTabClick}
        onMoveTab={handleMoveTab}
        renderTab={renderTab}
      />
    </aside>
  );
});
