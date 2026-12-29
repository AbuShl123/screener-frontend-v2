import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ParseKeys } from 'i18next';
import { NotificationsSettings } from './NotificationsSettings';
import { ClassificationRules } from './ClassificationRules';

/**
 * Full-screen Settings overlay (design template "Dashboard Page — Final"). A left nav
 * rail switches sections; **Notifications** and **Classification rules** are built —
 * **Appearance** is shown but inert (dimmed, `SOON` chip) per the module plans.
 *
 * The dialog is ALWAYS mounted and toggled via opacity/visibility/pointer-events + a
 * subtle scale (matching the template), which preserves the entrance/exit transition and
 * avoids a remount. `onClose` fires on backdrop click, the header ×, and Escape.
 */

type Tab = 'notifications' | 'rules' | 'appearance';

interface NavItem {
  id: Tab;
  labelKey: ParseKeys<'settings'>;
  disabled: boolean;
}

const NAV: NavItem[] = [
  { id: 'notifications', labelKey: 'modal.nav.notifications', disabled: false },
  { id: 'rules', labelKey: 'modal.nav.rules', disabled: false },
  { id: 'appearance', labelKey: 'modal.nav.appearance', disabled: true },
];

// `memo`: the modal stays mounted on the dashboard, whose page re-renders on every feed flush
// in importance sort; with a stable `onClose` it re-renders only on `open` or its own state.
export const SettingsModal = memo(function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('settings');
  const [tab, setTab] = useState<Tab>('rules');

  // Close on Escape while open (backdrop click + header × cover the pointer cases).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Lock body scroll while open so the dashboard behind the modal can't scroll.
  useEffect(() => {
    if (!open) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-8
                 bg-[rgba(1,2,4,0.76)]
                 [transition:opacity_160ms_ease,visibility_160ms_ease]"
      style={{
        opacity: open ? 1 : 0,
        visibility: open ? 'visible' : 'hidden',
        pointerEvents: open ? 'auto' : 'none',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t('modal.title')}
        // `settings-modal` (index.css) re-scopes the color tokens to the lighter slate palette.
        className="settings-modal flex h-[min(90vh,800px)] w-full max-w-[1200px] flex-col overflow-hidden
                   rounded-[14px] border border-white/26 bg-surface text-text shadow-[var(--shadow-card)]
                   [transition:transform_180ms_cubic-bezier(0.22,0.61,0.36,1)]"
        style={{ transform: open ? 'scale(1)' : 'scale(0.985)' }}
      >
        {/* Header */}
        <div className="flex flex-none items-center justify-between gap-3 border-b border-border
                        bg-raised py-[18px] pr-5 pl-5 sm:pl-6">
          <span className="text-[18px] font-semibold tracking-[-0.01em] text-text">{t('modal.title')}</span>
          <button
            type="button"
            onClick={onClose}
            title={t('modal.close')}
            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border
                       border-border-input text-[16px] leading-none text-text-secondary transition-colors
                       hover:bg-white/5 hover:text-text-strong"
          >
            ×
          </button>
        </div>

        {/* Body: nav rail + content. From `md` up: the original side-by-side layout with a
            248px rail. Below `md` the rail would leave the content column too narrow, so it
            becomes a horizontal tab strip above the content (scrollable if it doesn't fit). */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Nav rail */}
          <nav className="flex flex-none gap-[3px] overflow-x-auto border-b border-border-subtle
                          bg-surface-marketing px-3 py-2
                          md:w-[248px] md:flex-col md:overflow-visible md:border-r md:border-b-0 md:px-3.5 md:py-[18px]">
            {NAV.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.disabled ? undefined : () => setTab(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-lg px-3
                              py-[11px] text-left text-[14px] whitespace-nowrap transition-colors
                              md:w-full md:shrink md:whitespace-normal ${
                                item.disabled
                                  ? 'cursor-default text-text-dim'
                                  : active
                                    ? 'bg-accent/20 text-text'
                                    : 'text-text-secondary hover:bg-white/[0.04] hover:text-text'
                              }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`h-[9px] w-[9px] flex-none rotate-45 rounded-[2px] ${
                        active ? 'bg-accent' : 'border border-border-input'
                      }`}
                    />
                    {t(item.labelKey)}
                  </span>
                  {item.disabled && (
                    <span className="rounded border border-border-input px-1 py-px font-mono text-[10px] tracking-[0.12em] text-text-dim">
                      {t('modal.soon')}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Content */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-9 scrollbar-slim sm:px-8 sm:pt-7">
            {tab === 'notifications' && <NotificationsSettings open={open} />}
            {tab === 'rules' && <ClassificationRules open={open} />}
          </div>
        </div>
      </div>
    </div>
  );
});
