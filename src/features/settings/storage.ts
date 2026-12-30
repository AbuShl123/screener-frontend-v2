/**
 * Thin, synchronous localStorage layer for the notification settings (minimum tier +
 * muted tickers + per-alert-type muted venues) and the dashboard theme. Mirrors
 * [`auth/storage.ts`](../auth/storage.ts): every access is try/catch-guarded so disabled/private-mode storage can never crash boot, and
 * the store can hydrate synchronously before React mounts (the feed client reads settings
 * via `getState()` on the hot path — see the module plan §3).
 *
 * Settings are device-level, not per-user: they persist across logout/login on the same
 * device. No backend endpoint exists for them — they're pure client filters.
 */

const KEYS = {
  minTier: 'screener.settings.minTier',
  mutedTickers: 'screener.settings.mutedTickers', // JSON string[] of bookKey() values
  // JSON string[] of venueKey() values. Order book (depth) mutes: the key predates trade alerts,
  // when venue mutes were depth-only, so it keeps its name and existing mutes carry over as is.
  mutedVenues: 'screener.settings.mutedVenues',
  mutedTradeVenues: 'screener.settings.mutedTradeVenues', // JSON string[] of venueKey() values
  theme: 'screener.settings.theme', // Theme
} as const;

export interface StoredSettings {
  minTier: number; // 1–4, the full tier range (doc §3.5: tier 0 does not exist)
  muted: string[]; // bookKey(symbol, market) values
  // venueKey(exchange, market) values (`EXCHANGE_MARKET`), one list per alert type. Both store
  // the MUTED set, so a venue that appears later (a new exchange or market) is unmuted by default.
  mutedVenues: string[]; // order book (depth) notifications
  mutedTradeVenues: string[]; // large-trade alerts
}

const DEFAULTS: StoredSettings = { minTier: 1, muted: [], mutedVenues: [], mutedTradeVenues: [] };

/** Clamp an unknown value to an integer tier in [1, 4]; falls back to 1. */
function clampTier(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.min(4, Math.max(1, Math.trunc(n)));
}

/** Parse a JSON string[]: drop non-strings, dedupe; anything malformed → []. */
function readStringList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === 'string'))];
  } catch {
    return [];
  }
}

/** Returns baked-in defaults on any missing/malformed value — never throws. */
export function loadSettings(): StoredSettings {
  try {
    return {
      minTier: clampTier(localStorage.getItem(KEYS.minTier)),
      muted: readStringList(KEYS.mutedTickers),
      mutedVenues: readStringList(KEYS.mutedVenues),
      mutedTradeVenues: readStringList(KEYS.mutedTradeVenues),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Best-effort write; a storage failure just means settings stay in-memory this session. */
export function saveSettings(s: StoredSettings): void {
  try {
    localStorage.setItem(KEYS.minTier, String(s.minTier));
    localStorage.setItem(KEYS.mutedTickers, JSON.stringify(s.muted));
    localStorage.setItem(KEYS.mutedVenues, JSON.stringify(s.mutedVenues));
    localStorage.setItem(KEYS.mutedTradeVenues, JSON.stringify(s.mutedTradeVenues));
  } catch {
    // Storage unavailable — settings behave as in-memory for this session only.
  }
}

export type Theme = 'dark' | 'light';

/** The saved dashboard theme; dark when missing, malformed or unreadable. */
export function loadTheme(): Theme {
  try {
    return localStorage.getItem(KEYS.theme) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

/** Best-effort write, like `saveSettings`. */
export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // Storage unavailable — the theme lasts for this session only.
  }
}
