import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  PaneTabBar,
  TAB_ICONS,
  tabButtonId,
  type TabDragHandlers,
} from '@/features/orderbook/components/PaneTabBar';
import {
  zoneOf,
  type NotificationTab,
  type PaneLayout,
  type PaneZone,
} from '@/features/orderbook/notifications/paneLayout';

/** Pointer travel (px) that turns a press on a tab into a drag. */
const DRAG_THRESHOLD_PX = 6;
const MIN_SPLIT = 0.25;
const MAX_SPLIT = 0.75;
const SPLIT_KEY_STEP = 0.05;

const clampSplit = (v: number): number => Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, v));

interface Press {
  tab: NotificationTab;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
}

interface NotificationPanesProps {
  layout: PaneLayout;
  onTabClick: (tab: NotificationTab) => void;
  onMoveTab: (tab: NotificationTab, to: PaneZone) => void;
  /** The list (or ladder) of a pane's active tab. */
  renderTab: (tab: NotificationTab) => ReactNode;
}

/**
 * The panel's one or two stacked panes. Dragging a tab onto the lower half opens a second pane,
 * so two alert types are visible at once; dragging tabs between the panes regroups them, and
 * emptying a pane closes it. The divider resizes the panes. A tab's context menu moves it without
 * dragging (keyboard: the menu key or Shift+F10).
 *
 * Dragging uses pointer events rather than HTML5 drag and drop, which touch screens don't fire
 * and Firefox has not supported on `<button>`. The ghost follows the pointer through a direct
 * style write, so React renders only when the drop target changes.
 */
export function NotificationPanes({
  layout,
  onTabClick,
  onMoveTab,
  renderTab,
}: NotificationPanesProps) {
  const { t } = useTranslation('orderbook');
  /** Height share of the top pane while split. */
  const [split, setSplit] = useState(0.5);
  /** The dragged tab and where the ghost first appeared, in container coordinates. */
  const [drag, setDrag] = useState<{ tab: NotificationTab; x: number; y: number } | null>(null);
  /** The pane the dragged tab would land in if dropped now. */
  const [over, setOver] = useState<PaneZone | null>(null);
  const [menuTab, setMenuTab] = useState<NotificationTab | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  /** A finished drag still fires a click on its tab; this swallows it. */
  const suppressClick = useRef(false);

  const isSplit = layout.bottom !== null;

  const endDrag = () => {
    press.current = null;
    setDrag(null);
    setOver(null);
  };

  /** Where dropping `tab` at this point would move it, or null if nowhere. */
  const dropZoneAt = (tab: NotificationTab, clientX: number, clientY: number): PaneZone | null => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return null;
    if (clientX < box.left || clientX > box.right) return null;
    if (clientY < box.top || clientY > box.bottom) return null;
    const boundary = isSplit ? split : 0.5;
    const zone = clientY - box.top < box.height * boundary ? 'top' : 'bottom';
    return zone === zoneOf(layout, tab) ? null : zone;
  };

  const dragHandlers: TabDragHandlers = {
    onPointerDown(e, tab) {
      suppressClick.current = false;
      // Ctrl+click is the context menu on macOS.
      if (e.button !== 0 || !e.isPrimary || e.ctrlKey) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      press.current = {
        tab,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        dragging: false,
      };
    },
    onPointerMove(e) {
      const p = press.current;
      const box = containerRef.current?.getBoundingClientRect();
      if (!p || !box || p.pointerId !== e.pointerId) return;
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      if (!p.dragging) {
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD_PX) return;
        p.dragging = true;
        suppressClick.current = true;
        setDrag({ tab: p.tab, x, y });
      } else if (ghostRef.current) {
        ghostRef.current.style.transform = ghostTransform(x, y);
      }
      setOver(dropZoneAt(p.tab, e.clientX, e.clientY));
    },
    onPointerUp(e) {
      const p = press.current;
      if (!p || p.pointerId !== e.pointerId) return;
      const zone = p.dragging ? dropZoneAt(p.tab, e.clientX, e.clientY) : null;
      endDrag();
      if (zone) onMoveTab(p.tab, zone);
    },
    onPointerCancel: endDrag,
  };

  const handleTabClick = (tab: NotificationTab, detail: number) => {
    if (suppressClick.current && detail > 0) return;
    onTabClick(tab);
  };

  const openMenu = (tab: NotificationTab) => {
    endDrag();
    setMenuTab(tab);
  };

  // Escape cancels a drag, or closes the menu and hands focus back to its tab.
  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging && menuTab === null) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      press.current = null;
      setDrag(null);
      setOver(null);
      setMenuTab(null);
      if (menuTab) document.getElementById(tabButtonId(menuTab))?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDragging, menuTab]);

  const resizeTo = (e: PointerEvent<HTMLDivElement>) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setSplit(clampSplit((e.clientY - box.top) / box.height));
  };
  const resizeByKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowUp' ? -SPLIT_KEY_STEP : e.key === 'ArrowDown' ? SPLIT_KEY_STEP : 0;
    if (step === 0) return;
    e.preventDefault();
    setSplit((s) => clampSplit(s + step));
  };

  const panes = [
    { zone: 'top' as const, pane: layout.top, grow: isSplit ? split : 1 },
    ...(layout.bottom ? [{ zone: 'bottom' as const, pane: layout.bottom, grow: 1 - split }] : []),
  ];
  const menuTarget = menuTab && (zoneOf(layout, menuTab) === 'bottom' ? 'top' : 'bottom');

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col">
      {panes.map(({ zone, pane, grow }) => {
        const label = !isSplit
          ? t('panel.tabs.label')
          : zone === 'top'
            ? t('panel.panes.top')
            : t('panel.panes.bottom');
        return (
          <Fragment key={zone}>
            {zone === 'bottom' && (
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label={t('panel.panes.resize')}
                aria-valuemin={MIN_SPLIT * 100}
                aria-valuemax={MAX_SPLIT * 100}
                aria-valuenow={Math.round(split * 100)}
                title={t('panel.panes.resize')}
                tabIndex={0}
                onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                onPointerMove={resizeTo}
                onKeyDown={resizeByKey}
                className="group flex h-[9px] flex-none cursor-row-resize touch-none items-center
                           justify-center border-y border-border bg-input outline-none"
              >
                <span
                  className="h-[3px] w-9 rounded-[2px] bg-text-muted transition-colors
                             group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent"
                />
              </div>
            )}
            <section
              aria-label={label}
              className="relative flex min-h-0 flex-col"
              style={{ flex: `${grow} 1 0px` }}
            >
              <PaneTabBar
                pane={pane}
                label={label}
                dragging={isDragging}
                drag={dragHandlers}
                onTabClick={handleTabClick}
                onTabMenu={openMenu}
              />
              <div
                key={pane.active} // a newly shown list starts at its newest alert
                role="tabpanel"
                aria-labelledby={tabButtonId(pane.active)}
                // `isolate`: keeps the cards' own z-indexes below the drop targets and the menu
                className="isolate flex min-h-0 flex-1 flex-col"
              >
                {renderTab(pane.active)}
              </div>
              {isSplit && drag && zoneOf(layout, drag.tab) !== zone && (
                <div
                  className={`pointer-events-none absolute inset-1.5 z-[3] rounded-[10px] border-2
                              border-dashed border-accent ${
                                over === zone ? 'bg-accent/18' : 'bg-accent/6'
                              }`}
                />
              )}
            </section>
          </Fragment>
        );
      })}

      {/* While there is no bottom pane yet: where dropping a tab opens one. */}
      {drag && !isSplit && (
        <div
          className={`pointer-events-none absolute inset-x-1.5 bottom-1.5 z-[4] flex h-1/2 items-center
                      justify-center rounded-[10px] border-2 border-dashed border-accent font-mono
                      text-[12px] tracking-[0.04em] text-text ${
                        over === 'bottom'
                          ? 'bg-[color-mix(in_oklab,var(--color-accent)_18%,var(--color-surface))]'
                          : 'bg-[color-mix(in_oklab,var(--color-accent)_6%,var(--color-surface))]'
                      }`}
        >
          {t('panel.panes.dropHere')}
        </div>
      )}

      {drag && (
        // React re-applies this inline transform only if `drag` changes, i.e. never mid-drag.
        <div
          ref={ghostRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-[7] flex items-center gap-1.5
                     rounded-lg border border-accent bg-input px-3 py-2 text-[13px] whitespace-nowrap
                     text-text opacity-90 shadow-[var(--shadow-card)]"
          style={{ transform: ghostTransform(drag.x, drag.y) }}
        >
          {TAB_ICONS[drag.tab]}
          {t(`panel.tabs.${drag.tab}`)}
        </div>
      )}

      {menuTab && menuTarget && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('panel.panes.closeMenu')}
            onClick={() => setMenuTab(null)}
            className="absolute inset-0 z-[5] cursor-default"
          />
          <button
            type="button"
            autoFocus
            onClick={() => {
              setMenuTab(null);
              onMoveTab(menuTab, menuTarget);
            }}
            className="absolute right-3 z-[6] rounded-lg border border-border-input bg-input px-3.5
                       py-[9px] text-[13px] text-text shadow-[var(--shadow-card)] transition-colors hover:border-accent"
            style={{ top: menuTarget === 'top' ? `calc(${split * 100}% + 48px)` : 44 }}
          >
            {menuTarget === 'top' ? t('panel.panes.moveToTop') : t('panel.panes.moveToBottom')}
          </button>
        </>
      )}
    </div>
  );
}

/** Centers the ghost on the pointer. */
const ghostTransform = (x: number, y: number): string =>
  `translate(${x}px, ${y}px) translate(-50%, -50%)`;
