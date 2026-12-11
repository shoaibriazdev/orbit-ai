'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { Button, ErrorText, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<'password' | 'mfa'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needsSetup: boolean }>('/auth/setup-status')
      .then((r) => r.needsSetup && router.replace('/setup'))
      .catch(() => undefined);
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (step === 'password') {
        const r = await api<{ mfaRequired: boolean }>('/auth/login', { body: { email, password } });
        if (r.mfaRequired) setStep('mfa');
        else router.replace('/command-center');
      } else {
        await api('/auth/login/mfa', { body: { code } });
        router.replace('/command-center');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title={step === 'password' ? 'Sign in' : 'Two-factor code'} subtitle={step === 'password' ? 'Welcome back.' : 'Enter the 6-digit code from your authenticator app.'}>
      <form onSubmit={submit} className="space-y-4">
        {step === 'password' ? (
          <>
            <Field label="Email">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Password">
              <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field label="Authentication code">
            <Input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
        <ErrorText error={error} />
        <Button type="submit" className="w-full" loading={busy}>
          {step === 'password' ? 'Sign in' : 'Verify'}
        </Button>
      </form>
    </AuthCard>
  );
}
