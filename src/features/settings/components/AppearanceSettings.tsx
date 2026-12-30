import { useTranslation } from 'react-i18next';
import type { Theme } from '../storage';
import { useThemeStore } from '../themeStore';

/**
 * The Settings → Appearance content pane (design template "Dashboard Page — Final"): one preview
 * card per theme; a click applies it at once. Modal only — the theme covers just the dashboard,
 * so the routed `/account/settings` page doesn't show it.
 */
const THEMES: readonly Theme[] = ['dark', 'light'];

export function AppearanceSettings() {
  const { t } = useTranslation('settings');
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);

  return (
    <section className="flex flex-col gap-[15px]">
      <div>
        <h3 className="mb-1.5 text-[16px] font-semibold text-text">{t('appearance.heading')}</h3>
        <p className="max-w-[54ch] text-[14px] leading-[1.55] text-text-secondary">
          {t('appearance.desc')}
        </p>
      </div>

      <div className="flex flex-wrap gap-3.5">
        {THEMES.map((id) => {
          const selected = id === theme;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(id)}
              className={`flex max-w-[360px] flex-[1_1_260px] cursor-pointer flex-col gap-3 rounded-[10px]
                          border p-3 text-left transition-colors ${
                            selected
                              ? 'border-accent bg-accent/12'
                              : 'border-border-input bg-raised hover:border-accent'
                          }`}
            >
              <ThemePreview colors={PREVIEW_COLORS[id]} />
              <span className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-text">{t(`appearance.${id}`)}</span>
                {selected && (
                  <span
                    className="rounded border border-accent/45 px-1.5 py-0.5 font-mono text-[10px]
                               tracking-[0.1em] text-accent"
                  >
                    {t('appearance.selected')}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

interface PreviewColors {
  bg: string;
  header: string;
  surface: string;
  line: string;
  text: string;
  accent: string;
  ask: string;
  bid: string;
}

/**
 * Literal copies of the two dashboard palettes in `index.css`, not tokens: each card shows its
 * own theme whichever one is active. `line` is the palette's border flattened onto its surface.
 */
const PREVIEW_COLORS: Record<Theme, PreviewColors> = {
  dark: {
    bg: '#06080c',
    header: '#070a0f',
    surface: '#0a0e14',
    line: '#232830',
    text: '#f2f5fa',
    accent: '#4ea8ff',
    ask: '#f26d6d',
    bid: '#3edc97',
  },
  light: {
    bg: '#e7dfd0',
    header: '#f4eee1',
    surface: '#faf6ee',
    line: '#d6cebd',
    text: '#211c14',
    accent: '#2f5fd0',
    ask: '#c03c2f',
    bid: '#0d7d52',
  },
};

const PREVIEW_BOOKS = [10, 110]; // x of each order book card
const PREVIEW_ALERTS = [22, 44, 66]; // y of each notification card
const PREVIEW_ROWS = [
  { y: 34, width: 28, side: 'ask' },
  { y: 43, width: 46, side: 'ask' },
  { y: 61, width: 40, side: 'bid' },
  { y: 70, width: 22, side: 'bid' },
] as const;

/** A miniature dashboard: header, two order books and the notifications panel. */
function ThemePreview({ colors: c }: { colors: PreviewColors }) {
  return (
    <svg viewBox="0 0 284 92" aria-hidden="true" className="block w-full rounded-md">
      <rect width="284" height="92" fill={c.bg} />
      <rect width="212" height="14" fill={c.header} />
      <rect x="10" y="4" width="6" height="6" rx="1" fill={c.accent} />
      <rect x="22" y="5" width="40" height="4" rx="1" fill={c.text} opacity="0.7" />

      {PREVIEW_BOOKS.map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <rect y="22" width="92" height="62" rx="4" fill={c.surface} stroke={c.line} />
          {PREVIEW_ROWS.map((row) => (
            <g key={row.y}>
              <rect x="8" y={row.y} width={row.width} height="5" rx="1" fill={c[row.side]} opacity="0.55" />
              <rect x="68" y={row.y + 1} width="16" height="3" rx="1" fill={c.text} opacity="0.45" />
            </g>
          ))}
          <path d="M8 54.5H84" stroke={c.line} strokeDasharray="3 3" />
        </g>
      ))}

      <rect x="212" width="72" height="92" fill={c.surface} />
      <path d="M212.5 0V92" stroke={c.line} />
      <rect x="220" y="7" width="34" height="4" rx="1" fill={c.text} opacity="0.8" />
      {PREVIEW_ALERTS.map((y) => (
        <g key={y}>
          <rect x="220" y={y} width="56" height="16" rx="3" fill={c.bg} stroke={c.line} />
          <rect x="225" y={y + 6} width="30" height="4" rx="1" fill={c.text} opacity="0.45" />
        </g>
      ))}
    </svg>
  );
}
