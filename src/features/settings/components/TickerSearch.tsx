import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Ticker search box whose results float over the content below instead of pushing it down.
 * Shared by the classification-rules and muted-tickers pickers, which own the query and render
 * the rows.
 *
 * The results are absolutely positioned inside the scrolling settings pane (like `Dropdown` in
 * `ruleBits.tsx`), so they scroll with the input. They open on typing or clicking the input;
 * Escape, a click elsewhere or tabbing out closes them and keeps the query. `onOpen` lets the
 * parent refresh the suggestions it shows for an empty query.
 */
export function TickerSearch({
  query,
  onQueryChange,
  onOpen,
  placeholder,
  heading,
  resultsClassName = '',
  children,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  /** Called when the input is clicked or typed in while no results are showing. */
  onOpen: () => void;
  placeholder: string;
  /** Small caption above the results. */
  heading?: string;
  resultsClassName?: string;
  /** The results (or a "no match" note); anything falsy means there is nothing to show. */
  children: ReactNode;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const showing = open && !!children;

  const show = () => {
    if (!showing) onOpen();
    setOpen(true);
  };

  useEffect(() => {
    if (!showing) return;
    resultsRef.current?.scrollIntoView({ block: 'nearest' });

    // Capture listeners. Click: runs before React's handlers, so a picked row is still in the
    // DOM for the `contains` check. Escape: stopped here so it closes only the results, not
    // the Settings modal, which listens on `window`.
    const onClick = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [showing]);

  return (
    <div
      ref={wrapperRef}
      className="relative flex items-center"
      onBlur={(e) => {
        // No `relatedTarget`: focus went nowhere (e.g. the focused row was just removed).
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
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
        className="pointer-events-none absolute left-3 text-text-dim"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        type="text"
        value={query}
        onChange={(e) => {
          onQueryChange(e.target.value);
          show();
        }}
        // Not on focus: it fires on mousedown, and scrolling the results into view would then
        // move the input away mid-click.
        onClick={show}
        placeholder={placeholder}
        autoComplete="off"
        className="box-border w-full rounded-lg border border-border-input bg-input py-[11px]
                   pr-3 pl-9 font-mono text-[12px] tracking-[0.02em] text-text outline-none
                   focus:border-accent"
      />
      {showing && (
        // z-5: above the pane's content, below the Settings page's sticky tab bar (z-6).
        <div
          ref={resultsRef}
          className={`absolute inset-x-0 top-[calc(100%+5px)] z-5 max-h-[300px] overflow-y-auto
                      rounded-[10px] border border-border-input bg-input shadow-xl shadow-black/60
                      scrollbar-slim ${resultsClassName}`}
        >
          {heading && (
            <div className="border-b border-border-subtle px-[13px] py-2 font-mono text-[10px]
                            tracking-[0.08em] text-text-muted">
              {heading}
            </div>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
