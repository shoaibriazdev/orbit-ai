import type { ReactNode } from 'react';
import { OrbitMark } from './company-mark';

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="orbit-bg flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-7 flex items-center gap-3">
        <OrbitMark className="h-11 w-11" />
        <span className="text-2xl font-semibold tracking-tight text-white">Orbit <span className="text-ai-300">AI</span></span>
      </div>
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-pop dark:bg-ink-900 dark:ring-1 dark:ring-ink-700">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
