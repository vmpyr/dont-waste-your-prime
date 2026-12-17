// Resolve hour12/weekStart from Intl; PATCH settings.resolvedLocale
// when the server's auto value differs.
import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { patchSettings, type UserSettings, type Weekday } from '@prime/contracts';
import { api } from '../api/client.ts';
import { queryKeys } from '../api/queryKeys.ts';
import { useMe } from './useQueries.ts';

export interface ResolvedLocale {
  hour12: boolean;
  weekStart: Weekday;
}

function resolveFromBrowser(): ResolvedLocale {
  let hour12 = false;
  let weekStart: Weekday = 1;
  try {
    const cycle = new Intl.DateTimeFormat().resolvedOptions().hourCycle;
    hour12 = cycle === 'h11' || cycle === 'h12';
    const locale = new Intl.Locale(navigator.language) as unknown as {
      getWeekInfo?: () => { firstDay?: number };
    };
    weekStart = (locale.getWeekInfo?.().firstDay as Weekday) ?? 1;
  } catch {
    /* fall through to 24h / Monday */
  }
  return { hour12, weekStart };
}

/**
 * Returns the locale the app should use for formatting, and persists it to
 * settings.resolvedLocale when it differs from the server's auto value.
 * Explicit hour12/weekStart settings take precedence; auto fields fall back
 * to the server-stored resolved value, then the browser.
 */
export function useResolvedLocale(settings?: UserSettings): ResolvedLocale {
  const queryClient = useQueryClient();
  const { data: meData } = useMe();

  const patch = useMutation({
    mutationFn: (resolvedLocale: ResolvedLocale) =>
      api(patchSettings, { body: { resolvedLocale } }).then((r) => r.data),
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.settings(), updated),
  });

  const browser = resolveFromBrowser();
  const settingsResolved = settings?.resolvedLocale ?? meData?.settings.resolvedLocale;
  const resolved: ResolvedLocale = {
    hour12: settings?.hour12 ?? settingsResolved?.hour12 ?? browser.hour12,
    weekStart: settings?.weekStart ?? settingsResolved?.weekStart ?? browser.weekStart,
  };

  useEffect(() => {
    // Keep the server's resolvedLocale in sync: explicit fields are mirrored
    // by the server itself, auto fields use the browser value.
    const want: ResolvedLocale = {
      hour12: settings?.hour12 ?? browser.hour12,
      weekStart: settings?.weekStart ?? browser.weekStart,
    };
    if (settingsResolved && (settingsResolved.hour12 !== want.hour12 || settingsResolved.weekStart !== want.weekStart)) {
      patch.mutate(want);
    }
  }, [settings?.hour12, settings?.weekStart, settingsResolved, browser.hour12, browser.weekStart]); // eslint-disable-line react-hooks/exhaustive-deps

  return resolved;
}