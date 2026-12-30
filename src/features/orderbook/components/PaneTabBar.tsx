import type { PointerEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ClusterIcon,
  DepthIcon,
  SpikeIcon,
  TradeIcon,
} from '@/features/orderbook/components/alertIcons';
import type { NotificationTab, Pane } from '@/features/orderbook/notifications/paneLayout';
import {
  useClusterUnread,
  useDepthUnread,
  useSpikeUnread,
  useTradeUnread,
} from '@/features/orderbook/notifications/useUnreadCounts';
import { useNotificationStore } from '@/stores/notificationStore';
import { useSpikeStore } from '@/stores/spikeStore';
import { useTradeStore } from '@/stores/tradeStore';

/** With more tabs than this in one pane, only the active tab keeps its name. */
const MAX_NAMED_TABS = 3;

export const TAB_ICONS: Record<NotificationTab, ReactNode> = {
  depth: <DepthIcon size={16} />,
  trades: <TradeIcon size={16} />,
  clusters: <ClusterIcon size={16} />,
  spikes: <SpikeIcon size={16} />,
};

const TAB_TITLE_KEYS = {
  depth: 'panel.tabs.depthTitle',
  trades: 'panel.tabs.tradesTitle',
  clusters: 'panel.tabs.clustersTitle',
  spikes: 'panel.tabs.spikesTitle',
} as const;

export const tabButtonId = (tab: NotificationTab): string => `notif-tab-${tab}`;

/** Pointer handlers that make the tabs draggable; owned by `NotificationPanes`. */
export interface TabDragHandlers {
  onPointerDown: (e: PointerEvent<HTMLButtonElement>, tab: NotificationTab) => void;
  onPointerMove: (e: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
}

interface PaneTabBarProps {
  pane: Pane;
  label: string;
  dragging: boolean;
  drag: TabDragHandlers;
  /** `detail` is the click event's: 0 for a keyboard activation. */
  onTabClick: (tab: NotificationTab, detail: number) => void;
  onTabMenu: (tab: NotificationTab) => void;
}

/** One pane's tabs, plus the button that clears the pane's active list. */
export function PaneTabBar({
  pane,
  label,
  dragging,
  drag,
  onTabClick,
  onTabMenu,
}: PaneTabBarProps) {
  const { t } = useTranslation('orderbook');
  const unread: Record<NotificationTab, number> = {
    depth: useDepthUnread(),
    trades: useTradeUnread(),
    clusters: useClusterUnread(),
    spikes: useSpikeUnread(),
  };
  const collapse = pane.tabs.length > MAX_NAMED_TABS;
  // Three named tabs only fit the 340px panel with tighter padding.
  const padding = pane.tabs.length === MAX_NAMED_TABS ? 'px-1.5' : 'px-3.5';

  return (
    <div className="flex flex-none items-stretch gap-1 border-b border-border-subtle px-2.5">
      <div role="tablist" aria-label={label} className="flex min-w-0 flex-1 gap-1">
        {pane.tabs.map((tab) => {
          const active = tab === pane.active;
          const named = active || !collapse;
          const title = t(TAB_TITLE_KEYS[tab]);
          const count = unread[tab];
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={tabButtonId(tab)}
              aria-selected={active}
              aria-label={count > 0 ? t('panel.tabs.unread', { label: title, n: count }) : title}
              title={title}
              onClick={(e) => onTabClick(tab, e.detail)}
              onContextMenu={(e) => {
                e.preventDefault();
                onTabMenu(tab);
              }}
              onPointerDown={(e) => drag.onPointerDown(e, tab)}
              onPointerMove={drag.onPointerMove}
              onPointerUp={drag.onPointerUp}
              onPointerCancel={drag.onPointerCancel}
              className={`relative -mb-px inline-flex min-w-0 touch-none items-center justify-center
                          border-b-2 pt-[13px] pb-[11px] font-sans text-[13px] select-none
                          [transition:color_200ms_ease,border-color_200ms_ease] hover:text-text-strong
                          motion-reduce:transition-none ${padding} ${
                            active ? 'border-accent text-text' : 'border-transparent text-text-muted'
                          } ${dragging ? 'cursor-grabbing' : 'cursor-pointer'}`}
            >
              {TAB_ICONS[tab]}
              {/* The 0fr ↔ 1fr track animates the name to and from its natural width. */}
              <span
                className={`grid min-w-0 duration-200 motion-reduce:transition-none
                            transition-[grid-template-columns,margin-left,opacity] ${
                              named
                                ? 'ml-1.5 grid-cols-[1fr] opacity-100'
                                : 'ml-0 grid-cols-[0fr] opacity-0'
                            }`}
              >
                <span className="min-w-0 truncate text-left">{t(`panel.tabs.${tab}`)}</span>
              </span>
              {/* A tab whose list is on screen always counts 0 (the stores' `setViewing`). */}
              {count > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 right-0 inline-flex h-[17px] min-w-[17px] items-center
                             justify-center rounded-full bg-accent px-1 font-mono text-[10px]
                             leading-none font-semibold text-accent-ink"
                >
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <ClearButton tab={pane.active} />
    </div>
  );
}

/**
 * Empties `tab`'s list (depth: does not affect the cooldown dedup; trades / spikes: cleared
 * alerts stay out of later snapshot replays). Clusters are live state with nothing to clear, so
 * there the button stays but is disabled.
 */
function ClearButton({ tab }: { tab: NotificationTab }) {
  const { t } = useTranslation('orderbook');
  const hasDepth = useNotificationStore((s) => s.notifications.length > 0);
  const clearDepth = useNotificationStore((s) => s.clear);
  const hasTrades = useTradeStore((s) => s.trades.length > 0);
  const clearTrades = useTradeStore((s) => s.clear);
  const hasSpikes = useSpikeStore((s) => s.spikes.length > 0);
  const clearSpikes = useSpikeStore((s) => s.clear);

  const { label, onClear } = {
    depth: { label: t('panel.clearAll'), onClear: hasDepth ? clearDepth : undefined },
    trades: { label: t('panel.clearTrades'), onClear: hasTrades ? clearTrades : undefined },
    clusters: { label: t('panel.clearClusters'), onClear: undefined },
    spikes: { label: t('panel.clearSpikes'), onClear: hasSpikes ? clearSpikes : undefined },
  }[tab];

  return (
    <button
      type="button"
      onClick={onClear}
      disabled={!onClear}
      title={label}
      aria-label={label}
      className="inline-flex h-[30px] w-[30px] flex-none items-center justify-center self-center
                 rounded-lg border border-border-input text-text-secondary transition-colors
                 enabled:hover:bg-overlay/5 enabled:hover:text-danger
                 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 6h18" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
      </svg>
    </button>
  );
}
