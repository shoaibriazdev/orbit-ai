'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { Button, ErrorText, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

export default function SetupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '', orgName: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needsSetup: boolean }>('/auth/setup-status')
      .then((r) => !r.needsSetup && router.replace('/login'))
      .catch(() => undefined);
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api<{ requireAdmin2fa: boolean }>('/auth/setup', { body: form });
      router.replace(result.requireAdmin2fa ? '/settings?tab=security' : '/command-center');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <AuthCard title="First-time setup" subtitle="Create the platform administrator and your first organization. This page works only once.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Your name">
          <Input required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Email">
          <Input type="email" required value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Password" hint="At least 10 characters, using two of: lowercase, uppercase, numbers, symbols.">
          <Input type="password" autoComplete="new-password" required value={form.password} onChange={set('password')} />
        </Field>
        <Field label="Organization (agency) name">
          <Input required value={form.orgName} onChange={set('orgName')} />
        </Field>
        <ErrorText error={error} />
        <Button type="submit" className="w-full" loading={busy}>
          Create administrator
        </Button>
      </form>
    </AuthCard>
  );
}
