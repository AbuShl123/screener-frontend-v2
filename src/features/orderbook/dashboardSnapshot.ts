import { useOrderbookStore } from '@/stores/orderbookStore';
import { filterVisibleKeys } from './exchangeFilter';
import { useExchangeFilterStore } from './exchangeFilterStore';
import { sortKeys } from './sortOrderbooks';
import type { BookKey } from './types';

/**
 * The books on the dashboard right now: a one-off read, NOT a subscription, so callers don't
 * re-render with the feed. The header's exchange filter applies; the order is always by
 * importance (the dashboard's default sort). Empty until the feed has delivered a snapshot,
 * and after leaving the dashboard it still holds the last books seen there.
 */
export function dashboardBookKeys(): BookKey[] {
  const { keys, books } = useOrderbookStore.getState();
  const { hidden } = useExchangeFilterStore.getState();
  return sortKeys(filterVisibleKeys(keys, books, hidden), books, 'importance', hidden);
}
