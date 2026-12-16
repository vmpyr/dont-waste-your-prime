// Debounced settings PATCH with optimistic cache updates:
// `patch()` applies to the cached `['settings']` query immediately, then a
// single PATCH flushes the accumulated diff 600ms after the last change.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { patchSettings, type UserSettings, type UserSettingsPatch } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';

export interface SettingsPatchHandle {
  /** Apply an optimistic patch now; the network flush is debounced. */
  patch: (p: UserSettingsPatch) => void;
  /** True while a PATCH is in flight. */
  saving: boolean;
}

export function useSettingsPatch(): SettingsPatchHandle {
  const queryClient = useQueryClient();
  const timer = useRef<number | undefined>(undefined);
  const queue = useRef<UserSettingsPatch>({});
  const [saving, setSaving] = useState(false);

  const flush = useCallback(() => {
    const body = { ...queue.current };
    queue.current = {};
    if (Object.keys(body).length === 0) return;
    setSaving(true);
    api(patchSettings, { body })
      .then((r) => {
        queryClient.setQueryData(queryKeys.settings(), r.data);
        setSaving(false);
      })
      .catch(() => {
        // Optimistic value stays; the next change re-sends it.
        queryClient.invalidateQueries({ queryKey: queryKeys.settings() });
        setSaving(false);
      });
  }, [queryClient]);

  const patch = useCallback(
    (p: UserSettingsPatch) => {
      const current = queryClient.getQueryData<UserSettings>(queryKeys.settings());
      if (current) queryClient.setQueryData(queryKeys.settings(), { ...current, ...p });
      queue.current = { ...queue.current, ...p };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 600);
    },
    [flush, queryClient],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { patch, saving };
}
