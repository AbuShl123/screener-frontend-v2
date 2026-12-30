import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession, withAuth } from '@/features/auth';
import { ApiError } from '@/lib/api';
import * as api from './api';
import { ruleKey, type CustomRule, type RuleTarget, type TierThreshold } from './schemas';

/**
 * React Query ownership of the active-ticker list (REST / server state → TanStack
 * Query cache, per CLAUDE.md's data-flow split). `withAuth` gives
 * refresh-on-403-then-retry for free.
 */

export const settingsKeys = {
  tickers: ['settings', 'tickers'] as const,
};

/**
 * Fetch `GET /api/tickers`. `enabled` is driven by the Settings modal being open — we
 * don't pull the ticker list until the user actually opens settings. Also gated on an
 * authenticated session so it stays idle before login.
 *
 * The backend refreshes the list every 3–4h; a 30-minute `staleTime` plus the re-fetch
 * on modal open (via `enabled` flipping) is plenty.
 */
export function useTickers(enabled: boolean) {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: settingsKeys.tickers,
    queryFn: () => withAuth((token) => api.tickers(token)),
    enabled: enabled && status === 'authenticated',
    staleTime: 30 * 60_000,
  });
}

/**
 * Classification-rule queries + mutations (Settings → Classification rules). Conventional
 * REST/server-state per CLAUDE.md — TanStack Query cache, not the real-time store. Every
 * call goes through `withAuth` (refresh-on-403-then-retry); the JSON-body subscription
 * `403` survives that retry and surfaces to the UI as an `ApiError` (handled per plan §7).
 *
 * Both queries take `enabled` driven by *(modal open && tab === 'rules')* so nothing is
 * fetched until the user actually visits the section — same lazy pattern as `useTickers`.
 */
export const rulesKeys = {
  default: ['settings', 'rules', 'default'] as const,
  custom: ['settings', 'rules', 'custom'] as const,
};

/** Ungated (`GET /api/rules/default`) — safe for any authenticated user incl. EXPIRED. */
export function useDefaultRule(enabled: boolean) {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: rulesKeys.default,
    queryFn: () => withAuth((t) => api.defaultRule(t)),
    enabled: enabled && status === 'authenticated',
    staleTime: 60 * 60_000, // defaults change rarely
  });
}

/**
 * Gated (`GET /api/rules`, active-subscription). For an EXPIRED user this lands in `isError`
 * with the JSON `403` — the pane degrades to an inline upgrade note rather than crashing.
 */
export function useCustomRules(enabled: boolean) {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: rulesKeys.custom,
    queryFn: () => withAuth((t) => api.customRules(t)),
    enabled: enabled && status === 'authenticated',
    staleTime: 5 * 60_000,
    retry: false, // a subscription-403 won't self-resolve — don't hammer it
  });
}

export interface RuleWrite {
  put?: { targets: RuleTarget[]; tiers: TierThreshold[] };
  reset: RuleTarget[];
}

/**
 * Write classification rules: `put` gives its targets one set of thresholds (`PUT`), `reset` puts
 * its targets back on the default rule (`DELETE`). Each is one all-or-nothing request.
 *
 * With both, the `PUT` goes first and the `DELETE` can still fail after it. Both are idempotent, so
 * saving again finishes the job, and an error refetches the list to show what was written.
 *
 * On success the cached list is updated directly — the server accepted exactly these targets —
 * so the UI never shows the old rule while the confirming refetch runs. A `400` can mean our
 * ticker list is stale ("X is not tracked on Y"), so it also refreshes that list.
 */
export function useWriteRules() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ put, reset }: RuleWrite) => {
      if (put && put.targets.length > 0) {
        const { tiers, targets } = put;
        await withAuth((t) => api.putRules(t, { assignments: [{ rule: { tiers }, targets }] }));
      }
      if (reset.length > 0) await withAuth((t) => api.deleteRules(t, { targets: reset }));
    },
    onSuccess: (_data, { put, reset }) => {
      const saved = put ? put.targets.map((target) => ({ ...target, tiers: put.tiers })) : [];
      const written = new Set([...saved, ...reset].map(ruleKey));
      qc.setQueryData<CustomRule[]>(
        rulesKeys.custom,
        (old) =>
          old && [
            ...old.filter((r) => !written.has(ruleKey(r))),
            ...saved,
          ],
      );
      void qc.invalidateQueries({ queryKey: rulesKeys.custom });
    },
    onError: (err, { put, reset }) => {
      if (put && put.targets.length > 0 && reset.length > 0) {
        void qc.invalidateQueries({ queryKey: rulesKeys.custom });
      }
      if (err instanceof ApiError && err.status === 400) {
        void qc.invalidateQueries({ queryKey: settingsKeys.tickers });
      }
    },
  });
}
