'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useSession } from './session';

/** Load data with loading/error state; re-runs when `deps` change. Pass a null path to skip. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const current = useRef(path);
  current.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (current.current === path) { setData(d); setError(null); } // a late answer for an old company must never show
    } catch (err) {
      if (current.current === path) setError((err as Error).message);
    } finally {
      if (current.current === path) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    setError(null);
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

export function usePermissions(): Set<string> {
  return useSession().permissions;
}
