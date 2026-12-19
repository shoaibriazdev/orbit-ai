'use client';

import { useEffect, useState } from 'react';
import { stored, store, useSession } from './session';

/** "This company" or "All companies", remembered for the overview, calendar and lists. */
export function useScope() {
  const { companyId } = useSession();
  const [scope, set] = useState<'one' | 'all'>('one');
  useEffect(() => { if (stored('orbit.scope') === 'all') set('all'); }, []);
  const setScope = (s: 'one' | 'all') => { store('orbit.scope', s); set(s); };
  return { scope, setScope, workspaceId: scope === 'one' ? companyId : null, query: scope === 'one' && companyId ? `workspaceId=${companyId}` : '' };
}
