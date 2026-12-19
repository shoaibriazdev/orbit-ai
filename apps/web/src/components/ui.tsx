'use client';

import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { create } from 'zustand';
import { CheckCircle2, CircleAlert, Loader2, X } from 'lucide-react';

/** Joins class names. For size classes the last one wins, so `className="w-40"` can narrow a full-width input. */
export function cn(...c: (string | false | null | undefined)[]) {
  const all = c.filter(Boolean).join(' ').split(/\s+/);
  const last = new Map<string, number>();
  all.forEach((k, i) => { const g = k.match(/^(w|h|px|min-h)-/)?.[1]; if (g) last.set(g, i); });
  return all.filter((k, i) => { const g = k.match(/^(w|h|px|min-h)-/)?.[1]; return !g || last.get(g) === i; }).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ai';

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }>(
  function Button({ variant = 'primary', loading, size = 'md', className, children, disabled, type = 'button', ...rest }, ref) {
    const styles: Record<Variant, string> = {
      primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-xs',
      ai: 'bg-ai-600 text-white hover:bg-ai-700 shadow-xs',
      secondary:
        'bg-white text-zinc-800 border border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 dark:bg-ink-800 dark:text-zinc-100 dark:border-ink-700 dark:hover:bg-ink-700',
      ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-ink-800 dark:hover:text-white',
      danger: 'bg-red-600 text-white hover:bg-red-700 shadow-xs',
    };
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
          styles[variant],
          className,
        )}
        {...rest}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {children}
      </button>
    );
  },
);

/** Square button with an icon. The label is required: it is the accessible name and the tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & { label: string; active?: boolean }>(function IconButton({ label, active, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-brand-500 [&_svg]:h-4 [&_svg]:w-4',
        active ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-ink-800 dark:hover:text-zinc-100',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

const fieldBase =
  'w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 transition focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/15 disabled:opacity-60 dark:border-ink-700 dark:bg-ink-900 dark:text-zinc-100 dark:placeholder:text-zinc-500';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(fieldBase, 'h-10', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, 'min-h-24 py-2', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(fieldBase, 'h-10 pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
      {children}
      {hint && <span className="block text-xs text-zinc-500 dark:text-zinc-400">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{hint}</span>}
      </label>
      <button
        id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50', checked ? 'bg-brand-600' : 'bg-zinc-300 dark:bg-ink-600')}
      >
        <span className={cn('absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform', checked && 'translate-x-4')} />
      </button>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('min-w-0 rounded-xl border border-zinc-200 bg-white dark:border-ink-700/80 dark:bg-ink-900', className)}>{children}</div>;
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'brand' | 'blue' | 'ai';
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const tones: Record<Tone, string> = {
    neutral: 'bg-zinc-100 text-zinc-700 dark:bg-ink-800 dark:text-zinc-300',
    green: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    amber: 'bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
    red: 'bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-200',
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200',
    blue: 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200',
    ai: 'bg-ai-50 text-ai-700 dark:bg-ai-500/20 dark:text-ai-300',
  };
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium', tones[tone], className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: 'live' | 'partial' | 'pending' }) {
  if (status === 'live') return <Badge tone="green">Working</Badge>;
  if (status === 'partial') return <Badge tone="amber">Partly working</Badge>;
  return <Badge tone="neutral">Not built yet</Badge>;
}

export function Alert({ tone = 'neutral', title, children, action }: { tone?: 'neutral' | 'red' | 'amber' | 'green'; title?: string; children?: ReactNode; action?: ReactNode }) {
  const tones = {
    neutral: 'border-zinc-200 bg-white text-zinc-700 dark:border-ink-700 dark:bg-ink-850 dark:text-zinc-300',
    red: 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100',
    amber: 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100',
  };
  return (
    <div role={tone === 'red' ? 'alert' : undefined} className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm', tones[tone])}>
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'text-[13px] leading-relaxed')}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-balance text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-12 text-center dark:border-ink-700">
      {icon && <div className="mb-3 text-zinc-400 [&_svg]:h-7 [&_svg]:w-7">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-[13px] text-zinc-500 dark:text-zinc-400">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-lg bg-zinc-200/70 dark:bg-ink-800', className)} />;
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[]; className?: string }) {
  return (
    <div role="tablist" className={cn('scroll-thin mb-5 flex gap-5 overflow-x-auto border-b border-zinc-200 dark:border-ink-700', className)}>
      {tabs.map((t) => (
        <button
          key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn(
            '-mb-px shrink-0 whitespace-nowrap border-b-2 px-0.5 pb-2.5 pt-1 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-brand-500',
            value === t.id ? 'border-brand-600 text-zinc-900 dark:border-brand-400 dark:text-white' : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode; title?: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-ink-800">
      {options.map((o) => (
        <button
          key={o.id} type="button" title={o.title} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={cn(
            'flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition focus-visible:outline-2 focus-visible:outline-brand-500 [&_svg]:h-4 [&_svg]:w-4',
            value === o.id ? 'bg-white text-zinc-900 shadow-xs dark:bg-ink-600 dark:text-white' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>;
}

/** Native dialog: focus stays inside and Escape closes it. */
export function Modal({ open, onClose, title, children, footer, size = 'md', side }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn(
        'bg-white p-0 text-zinc-900 shadow-pop dark:bg-ink-900 dark:text-zinc-100',
        side ? 'mb-0 ml-auto mr-0 mt-0 h-dvh max-h-dvh w-full max-w-3xl' : 'm-auto max-h-[88dvh] w-[calc(100%-2rem)] rounded-xl',
        !side && { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-6xl' }[size],
      )}
    >
      <div className={cn('flex flex-col', side ? 'h-dvh' : 'max-h-[88dvh]')}>
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-zinc-200 px-5 py-3.5 dark:border-ink-700">
          <h2 className="min-w-0 truncate text-base font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-ink-700">{footer}</div>}
      </div>
    </dialog>
  );
}

// ---------- Messages and questions ----------
interface ToastItem { id: number; text: string; tone: 'ok' | 'error'; action?: { label: string; run: () => void } }
interface Question { title: string; body?: ReactNode; confirm: string; danger?: boolean; input?: { label: string; placeholder?: string; required?: boolean }; resolve: (v: string | null) => void }
const useFeedback = create<{ toasts: ToastItem[]; question: Question | null }>(() => ({ toasts: [], question: null }));
let nextId = 1;

export function toast(text: string, tone: ToastItem['tone'] = 'ok', action?: ToastItem['action']) {
  const id = nextId++;
  useFeedback.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone, action }] }));
  setTimeout(() => useFeedback.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 9000 : 4500);
}
export const toastError = (err: unknown) => toast((err as Error).message || 'Something went wrong', 'error');

/** Ask before something that is hard to undo. Resolves to null when the person cancels. */
export function ask(q: Omit<Question, 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => useFeedback.setState({ question: { ...q, resolve } }));
}

export function FeedbackHost() {
  const { toasts, question } = useFeedback();
  const input = useRef<HTMLTextAreaElement>(null);
  const done = (v: string | null) => { question?.resolve(v); useFeedback.setState({ question: null }); };
  const box = useRef<HTMLDivElement>(null);
  // The popover layer keeps messages above open dialogs.
  useEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts.length]);
  return (
    <>
      <Modal
        open={!!question} onClose={() => done(null)} size="sm" title={question?.title}
        footer={<><Button variant="ghost" onClick={() => done(null)}>Cancel</Button><Button variant={question?.danger ? 'danger' : 'primary'} onClick={() => { const v = input.current?.value.trim() ?? ''; if (question?.input?.required && !v) { input.current?.focus(); return; } done(v); }}>{question?.confirm}</Button></>}
      >
        <div className="space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
          {question?.body}
          {question?.input && <Field label={question.input.label}><Textarea ref={input} autoFocus placeholder={question.input.placeholder} /></Field>}
        </div>
      </Modal>
      <div ref={box} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-auto bottom-4 right-4 m-0 w-[min(24rem,calc(100vw-2rem))] space-y-2 overflow-visible border-0 bg-transparent p-0">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex animate-rise items-start gap-2.5 rounded-xl bg-ink-900 px-4 py-3 text-sm text-white shadow-pop ring-1 ring-white/10">
            {t.tone === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />}
            <span className="min-w-0 flex-1 break-words">{t.text}</span>
            {t.action && <button className="shrink-0 font-medium text-brand-300 hover:text-white" onClick={t.action.run}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </>
  );
}
