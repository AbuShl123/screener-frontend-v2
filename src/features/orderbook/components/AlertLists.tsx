import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationCard } from '@/features/orderbook/components/NotificationCard';
import { SpikeCard } from '@/features/orderbook/components/SpikeCard';
import { TradeCard } from '@/features/orderbook/components/TradeCard';
import { useExchangeRegistry } from '@/features/orderbook/exchanges';
import { matches } from '@/features/orderbook/notifications/notificationSearch';
import { isVenueMuted } from '@/features/orderbook/notifications/settingsFilter';
import { matchesSpike } from '@/features/orderbook/notifications/spikeSearch';
import { matchesTrade } from '@/features/orderbook/notifications/tradeSearch';
import type { SizeMode } from '@/features/orderbook/pages/DashboardPage';
import { useNotificationSettingsStore } from '@/features/settings';
import { useNotificationStore } from '@/stores/notificationStore';
import { useSpikeStore } from '@/stores/spikeStore';
import { useTradeStore } from '@/stores/tradeStore';

/**
 * The panel's alert-log lists (clusters, being live state, have `ClusterList`). Each subscribes
 * to its own store and is memoized, so dragging a tab or resizing the panes re-renders no cards.
 * The stores keep newest-first order, so nothing is sorted here.
 *
 * Venue mutes from Settings apply at DISPLAY time, so alerts raised before a mute disappear at
 * once (new ones are dropped in `feedClient`). The header exchange filter deliberately does NOT
 * apply: it hides order book cards only.
 *
 * Every list subscribes to the registry `version`: the searches (and the depth cards) read
 * exchange labels non-reactively.
 */

export const DepthList = memo(function DepthList({
  query,
  sizeMode,
}: {
  query: string;
  sizeMode: SizeMode;
}) {
  const { t } = useTranslation('orderbook');
  const notifications = useNotificationStore((s) => s.notifications);
  const mutedVenues = useNotificationSettingsStore((s) => s.mutedVenues);
  useExchangeRegistry((s) => s.version);

  const visible = notifications.filter((n) => !isVenueMuted(n, mutedVenues) && matches(n, query));
  if (visible.length === 0) return <EmptyList message={t('panel.empty')} />;
  return visible.map((n) => <NotificationCard key={n.id} notification={n} sizeMode={sizeMode} />);
});

export const TradeList = memo(function TradeList({
  query,
  sizeMode,
}: {
  query: string;
  sizeMode: SizeMode;
}) {
  const { t } = useTranslation('orderbook');
  const trades = useTradeStore((s) => s.trades);
  const mutedTradeVenues = useNotificationSettingsStore((s) => s.mutedTradeVenues);
  useExchangeRegistry((s) => s.version);

  const visible = trades.filter(
    (tr) => !isVenueMuted(tr, mutedTradeVenues) && matchesTrade(tr, query),
  );
  if (visible.length === 0) return <EmptyList message={t('panel.emptyTrades')} />;
  return visible.map((tr) => <TradeCard key={tr.id} trade={tr} sizeMode={sizeMode} />);
});

export const SpikeList = memo(function SpikeList({ query }: { query: string }) {
  const { t } = useTranslation('orderbook');
  const spikes = useSpikeStore((s) => s.spikes);
  useExchangeRegistry((s) => s.version);

  const visible = spikes.filter((sp) => matchesSpike(sp, query));
  if (visible.length === 0) return <EmptyList message={t('panel.emptySpikes')} />;
  return visible.map((sp) => <SpikeCard key={sp.id} spike={sp} />);
});

function EmptyList({ message }: { message: string }) {
  return (
    <div className="py-7 text-center font-mono text-[12px] tracking-[0.04em] text-text-dim">
      {message}
    </div>
  );
}
