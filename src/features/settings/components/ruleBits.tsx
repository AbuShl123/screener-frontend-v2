import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ExchangeLogo } from '@/features/orderbook/components/ExchangeLogo';
import { exchangeMeta, type Exchange } from '@/features/orderbook/exchanges';
import { marketBadge } from '@/features/orderbook/format';
import type { Market } from '@/features/orderbook/types';
import { resolveLocale } from '@/lib/i18n/config';
import type { Venue } from '../ruleVenues';

/** Small pieces shared by the settings panes: tags, venue names and the inline dropdown. */

/** Venue names for sentences: "Binance Spot", and "A, B and C" (or "5 venues" past three). */
export function useVenueText() {
  const { t, i18n } = useTranslation('settings');
  const name = (v: Venue): string =>
    t('notifications.venues.name', {
      exchange: exchangeMeta(v.exchange).label,
      market: t(`notifications.venues.market.${v.market}`),
    });
  const names = (venues: readonly Venue[]): string =>
    venues.length > 3
      ? t('rules.venues', { count: venues.length })
      : new Intl.ListFormat(resolveLocale(i18n.language)).format(venues.map(name));
  return { name, names };
}

const TAG = 'flex-none rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.08em]';

export function MarketTag({ market, className = '' }: { market: Market; className?: string }) {
  const badge = marketBadge(market);
  return <span className={`${TAG} ${badge.className} ${className}`}>{badge.label}</span>;
}

export function AccentTag({ children }: { children: ReactNode }) {
  return <span className={`${TAG} border-accent/45 bg-accent/[0.12] text-accent`}>{children}</span>;
}

export function NeutralTag({ children }: { children: ReactNode }) {
  return <span className={`${TAG} border-border-input text-text-muted`}>{children}</span>;
}

/** Logo + exchange label, as it appears in triggers and menu rows. */
export function ExchangeName({ id, className = '' }: { id: Exchange; className?: string }) {
  return (
    <>
      <ExchangeLogo id={id} alt="" className="size-4 flex-none" />
      <span className={`truncate ${className}`}>{exchangeMeta(id).label}</span>
    </>
  );
}

interface DropdownProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Accessible name of the trigger. */
  label: string;
  disabled?: boolean;
  wrapperClassName: string;
  triggerClassName: string;
  menuClassName: string;
  trigger: ReactNode;
  /** The menu rows (`DropdownOption`s). */
  children: ReactNode;
}

/**
 * Inline dropdown: the menu is absolutely positioned under its trigger, inside the scrolling
 * settings pane, and scrolls itself into view. Focus moves to the first row on open and back to
 * the trigger on close. Escape closes only the menu, not the Settings modal behind it.
 */
export function Dropdown({
  open,
  onOpen,
  onClose,
  label,
  disabled = false,
  wrapperClassName,
  triggerClassName,
  menuClassName,
  trigger,
  children,
}: DropdownProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      menuRef.current?.scrollIntoView({ block: 'nearest' });
      menuRef.current
        ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
        ?.focus({ preventScroll: true });
    } else if (wasOpen.current && document.activeElement === document.body) {
      // The focused row was unmounted with the menu (a click elsewhere keeps its own focus).
      triggerRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open]);

  // Outside click. A CAPTURE listener: it runs before React's own click handlers, so one click
  // both dismisses the menu and does what it was aimed at, and the click that opened the menu
  // can't close it again.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) closeRef.current();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className={wrapperClassName}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.stopPropagation(); // the modal listens for Escape on `window`
          onClose();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
        onClick={open ? onClose : onOpen}
        className={triggerClassName}
      >
        {trigger}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="ml-auto flex-none text-text-muted"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          className={`absolute top-[calc(100%+5px)] z-10 box-border overflow-y-auto rounded-[10px] border
                      border-border-input bg-popover p-[5px] shadow-[var(--shadow-card)] scrollbar-slim
                      ${menuClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function DropdownOption({
  selected,
  disabled = false,
  onPick,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onPick}
      className={`flex w-full items-center gap-[9px] rounded-md px-[9px] py-2 text-left text-[14px]
                  outline-none focus-visible:bg-overlay/[0.09] ${
                    disabled
                      ? 'cursor-default text-text-muted'
                      : 'cursor-pointer text-text-strong hover:bg-overlay/[0.09]'
                  } ${selected ? 'bg-accent/[0.12]' : ''}`}
    >
      {children}
    </button>
  );
}
