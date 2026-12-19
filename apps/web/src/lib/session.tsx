'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { isRole, ROLE_INFO, type Permission } from '@aisos/core/permissions';
import { api, ApiError } from './api';

export interface Me {
  requireAdmin2fa: boolean;
  user: { id: string; email: string; name: string; isPlatformAdmin: boolean; totpEnabled: boolean };
  orgs: { id: string; name: string; role: string; autopilotStopped: boolean }[];
}

export interface Company {
  iconUrl: string | null;
  primaryColor: string | null;
  contentPolicy: 'general' | 'healthcare' | 'news';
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
  company: Company | null;
  can: (permission: Permission) => boolean;
  permissions: Set<string>;
  roleLabel: string;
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

export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function store(key: string, value: string) {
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
  const [access, setAccess] = useState<{ permissions: string[]; role: string }>({ permissions: [], role: '' });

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

  useEffect(() => {
    if (orgId) api<{ permissions: string[]; role: string }>(`/orgs/${orgId}`).then(setAccess).catch(() => setAccess({ permissions: [], role: '' }));
  }, [orgId, me]);
  const permissions = useMemo(() => new Set(access.permissions), [access]);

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
      company: companies.find((c) => c.id === companyId) ?? null,
      permissions,
      can: (p) => permissions.has(p),
      roleLabel: isRole(access.role) ? ROLE_INFO[access.role].label : '',
      setCompanyId: (id) => {
        if (orgId) store(`aisos.company.${orgId}`, id);
        setCompanyIdState(id);
      },
      reloadMe,
      reloadCompanies,
      mfaRequired,
    }),
    [me, orgId, companies, companyId, reloadMe, reloadCompanies, mfaRequired, permissions, access.role],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useSession must be used inside SessionProvider');
  return c;
}
