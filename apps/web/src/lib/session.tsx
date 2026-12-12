'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from './api';

export interface Me {
  requireAdmin2fa: boolean;
  user: { id: string; email: string; name: string; isPlatformAdmin: boolean; totpEnabled: boolean };
  orgs: { id: string; name: string; role: string; autopilotStopped: boolean }[];
}

export interface Company {
  id: string;
  name: string;
  industry: string | null;
  website: string | null;
  country: string | null;
  timezone: string;
  defaultLanguage: string;
  operatingMode: 'manual' | 'assisted' | 'autonomous';
  status: 'active' | 'archived';
}

interface SessionCtx {
  me: Me | null;
  orgId: string | null;
  org: Me['orgs'][number] | null;
  setOrgId: (id: string) => void;
  companies: Company[];
  companyId: string | null;
  setCompanyId: (id: string) => void;
  reloadMe: () => Promise<void>;
  reloadCompanies: () => Promise<void>;
  mfaRequired: boolean;
}

const Ctx = createContext<SessionCtx | null>(null);

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [orgId, setOrgIdState] = useState<string | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyIdState] = useState<string | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);

  const reloadMe = useCallback(async () => {
    try {
      const m = await api<Me>('/auth/me');
      setMe(m);
      const saved = stored('aisos.org');
      const pick = m.orgs.find((o) => o.id === saved)?.id ?? m.orgs[0]?.id ?? null;
      setOrgIdState((cur) => (cur && m.orgs.some((o) => o.id === cur) ? cur : pick));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.replace('/login');
    }
  }, [router]);

  const reloadCompanies = useCallback(async () => {
    if (!orgId) return;
    try {
      const r = await api<{ workspaces: Company[] }>(`/orgs/${orgId}/workspaces`);
      setMfaRequired(false);
      setCompanies(r.workspaces);
      const saved = stored(`aisos.company.${orgId}`);
      setCompanyIdState((cur) => {
        if (cur && r.workspaces.some((w) => w.id === cur)) return cur;
        return r.workspaces.find((w) => w.id === saved)?.id ?? r.workspaces[0]?.id ?? null;
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MFA_REQUIRED') setMfaRequired(true);
      setCompanies([]);
    }
  }, [orgId]);

  useEffect(() => {
    void reloadMe();
  }, [reloadMe]);
  useEffect(() => {
    setCompanyIdState(null);
    void reloadCompanies();
  }, [reloadCompanies]);

  const value = useMemo<SessionCtx>(
    () => ({
      me,
      orgId,
      org: me?.orgs.find((o) => o.id === orgId) ?? null,
      setOrgId: (id) => {
        store('aisos.org', id);
        setOrgIdState(id);
      },
      companies,
      companyId,
      setCompanyId: (id) => {
        if (orgId) store(`aisos.company.${orgId}`, id);
        setCompanyIdState(id);
      },
      reloadMe,
      reloadCompanies,
      mfaRequired,
    }),
    [me, orgId, companies, companyId, reloadMe, reloadCompanies, mfaRequired],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession must be used inside SessionProvider');
  return c;
}
