/**
 * Which alert tabs live in which pane of the notification panel, and which one each pane shows.
 * Pure: `DashboardPage` holds the layout, because the collapsed handles open the panel on a tab.
 */

/** The panel's alert streams, one tab each. */
export type NotificationTab = 'depth' | 'trades' | 'clusters' | 'spikes';

export type PaneZone = 'top' | 'bottom';

export interface Pane {
  tabs: readonly NotificationTab[];
  /** The tab whose list the pane shows; always one of `tabs`. */
  active: NotificationTab;
}

export interface PaneLayout {
  top: Pane;
  /** `null` until a tab is dragged down. A pane is never empty. */
  bottom: Pane | null;
}

export const INITIAL_PANE_LAYOUT: PaneLayout = {
  top: { tabs: ['depth', 'trades', 'clusters', 'spikes'], active: 'depth' },
  bottom: null,
};

export const zoneOf = (layout: PaneLayout, tab: NotificationTab): PaneZone =>
  layout.bottom?.tabs.includes(tab) ? 'bottom' : 'top';

/** Whether `tab`'s list is the one shown in its pane. */
export const isTabActive = (layout: PaneLayout, tab: NotificationTab): boolean =>
  layout.top.active === tab || layout.bottom?.active === tab;

/** Show `tab` in the pane it lives in. */
export function openTab(layout: PaneLayout, tab: NotificationTab): PaneLayout {
  if (isTabActive(layout, tab)) return layout;
  return layout.bottom && zoneOf(layout, tab) === 'bottom'
    ? { ...layout, bottom: { ...layout.bottom, active: tab } }
    : { ...layout, top: { ...layout.top, active: tab } };
}

/** `pane` without `tab`, or `null` if nothing is left in it. */
function without(pane: Pane, tab: NotificationTab): Pane | null {
  const tabs = pane.tabs.filter((t) => t !== tab);
  const first = tabs[0];
  if (first === undefined) return null;
  return { tabs, active: pane.active === tab ? first : pane.active };
}

/**
 * Move `tab` to the end of the other pane and show it there. Emptying either pane merges the
 * panel back into a single one.
 */
export function moveTab(layout: PaneLayout, tab: NotificationTab, to: PaneZone): PaneLayout {
  if (zoneOf(layout, tab) === to) return layout;
  if (to === 'bottom') {
    const bottom: Pane = { tabs: [...(layout.bottom?.tabs ?? []), tab], active: tab };
    const top = without(layout.top, tab);
    return top ? { top, bottom } : { top: bottom, bottom: null };
  }
  return {
    top: { tabs: [...layout.top.tabs, tab], active: tab },
    bottom: layout.bottom && without(layout.bottom, tab),
  };
}
