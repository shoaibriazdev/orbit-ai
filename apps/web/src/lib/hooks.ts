'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { useSession } from './session';

/** Load data with loading/error state; re-runs when `deps` change. Pass a null path to skip. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

export function usePermissions(): Set<string> {
  const { orgId } = useSession();
  const { data } = useApi<{ permissions: string[] }>(orgId ? `/orgs/${orgId}` : null);
  return new Set(data?.permissions ?? []);
}
