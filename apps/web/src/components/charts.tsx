'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from './ui';

/** Two validated series colours (colour-blind safe, light and dark). Order is fixed. */
export const SERIES = ['fill-[#2449ee] dark:fill-[#5b80ff]', 'fill-[#0d9488] dark:fill-[#14a38f]'];
const DOT = ['bg-[#2449ee] dark:bg-[#5b80ff]', 'bg-[#0d9488] dark:bg-[#14a38f]'];
const day = (d: string, long = false) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
const compact = (n: number) => Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Daily columns. More than 45 days are added up per week so columns stay readable. */
export function DayBars({ rows, series, height = 190, empty }: { rows: { day: string; [k: string]: number | string }[]; series: { key: string; label: string }[]; height?: number; empty: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    o.observe(box.current);
    return () => o.disconnect();
  }, [table]);

  const weekly = rows.length > 45;
  const data = weekly
    ? rows.reduce<typeof rows>((a, r, i) => { if (i % 7 === 0) a.push({ ...r }); else for (const s of series) a[a.length - 1][s.key] = Number(a[a.length - 1][s.key]) + Number(r[s.key]); return a; }, [])
    : rows;
  const max = Math.max(0, ...data.flatMap((r) => series.map((s) => Number(r[s.key]))));
  if (max === 0) return <p className="flex items-center justify-center px-6 text-center text-sm text-zinc-500 dark:text-zinc-400" style={{ height }}>{empty}</p>;

  const step = (() => { const raw = max / 3; const p = 10 ** Math.floor(Math.log10(raw)); return Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw)!); })();
  const top = Math.ceil(max / step) * step;
  const L = 38, B = 24, T = 8, pw = w - L, ph = height - B - T;
  const slot = pw / data.length, bar = Math.min(22, Math.max(2, (slot * 0.7 - 2 * (series.length - 1)) / series.length));
  const every = Math.ceil(data.length / Math.max(2, Math.floor(pw / 76)));
  const label = (d: string) => (weekly ? `Week from ${day(d)}` : day(d, true));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        <div className="flex gap-4">{series.length > 1 && series.map((s, i) => <span key={s.key} className="flex items-center gap-1.5"><span className={cn('h-2.5 w-2.5 rounded-sm', DOT[i])} />{s.label}</span>)}</div>
        <button type="button" className="font-medium hover:underline" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {table ? (
        <div className="scroll-thin overflow-y-auto" style={{ maxHeight: height }}>
          <table className="w-full text-sm"><thead className="text-left text-xs text-zinc-500"><tr><th className="py-1 font-medium">{weekly ? 'Week' : 'Day'}</th>{series.map((s) => <th key={s.key} className="text-right font-medium">{s.label}</th>)}</tr></thead>
            <tbody className="tabular-nums">{data.map((r) => <tr key={r.day} className="border-t border-zinc-100 dark:border-ink-800"><td className="py-1">{label(r.day)}</td>{series.map((s) => <td key={s.key} className="text-right">{Number(r[s.key]).toLocaleString()}</td>)}</tr>)}</tbody></table>
        </div>
      ) : (
        <div ref={box} className="relative" onMouseLeave={() => setAt(null)}>
          <svg width={w} height={height} role="img" aria-label={`${series.map((s) => s.label).join(' and ')} per ${weekly ? 'week' : 'day'}. Use Show table for the numbers.`}>
            {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => {
              const y = T + ph - (v / top) * ph;
              return <g key={v}><line x1={L} x2={w} y1={y} y2={y} className={v ? 'stroke-zinc-100 dark:stroke-ink-800' : 'stroke-zinc-300 dark:stroke-ink-600'} /><text x={L - 8} y={y + 4} textAnchor="end" className="fill-zinc-500 text-[11px] tabular-nums">{compact(v)}</text></g>;
            })}
            {data.map((r, i) => {
              const x0 = L + slot * i + (slot - (bar * series.length + 2 * (series.length - 1))) / 2;
              return (
                <g key={r.day} onMouseEnter={() => setAt(i)}>
                  <rect x={L + slot * i} y={T} width={slot} height={ph + B} className={at === i ? 'fill-zinc-100/80 dark:fill-ink-800/70' : 'fill-transparent'} />
                  {series.map((s, si) => {
                    const v = Number(r[s.key]);
                    if (!v) return null;
                    const bh = Math.max(2, (v / top) * ph), x = x0 + si * (bar + 2), y = T + ph - bh, rr = Math.min(4, bar / 2, bh);
                    return <path key={s.key} className={SERIES[si]} d={`M${x} ${y + bh}V${y + rr}Q${x} ${y} ${x + rr} ${y}H${x + bar - rr}Q${x + bar} ${y} ${x + bar} ${y + rr}V${y + bh}Z`} />;
                  })}
                  {i % every === 0 && slot * (data.length - i) > 30 && <text x={L + slot * i + slot / 2} y={height - 6} textAnchor="middle" className="fill-zinc-500 text-[11px]">{day(r.day)}</text>}
                </g>
              );
            })}
          </svg>
          {at !== null && data[at] && (
            <div className="pointer-events-none absolute top-1 z-10 rounded-lg bg-ink-900 px-3 py-2 text-xs text-white shadow-pop ring-1 ring-white/10" style={{ left: Math.min(w - 170, Math.max(0, L + slot * at + slot / 2 + (at > data.length / 2 ? -170 : 14))) }}>
              <p className="mb-1 text-zinc-300">{label(data[at].day)}</p>
              {series.map((s, i) => <p key={s.key} className="flex items-center gap-2 whitespace-nowrap"><span className={cn('h-2 w-2 rounded-sm', ['bg-[#5b80ff]', 'bg-[#14a38f]'][i])} /><span className="font-semibold tabular-nums">{Number(data[at][s.key]).toLocaleString()}</span>{s.label}</p>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for a few named amounts, each with its number. */
export function NamedBars({ rows }: { rows: { id: string; label: React.ReactNode; value: number; text?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.id} className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-2.5 rounded-sm bg-zinc-100 dark:bg-ink-800"><span className="block h-full rounded-r bg-[#2449ee] dark:bg-[#5b80ff]" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="min-w-8 text-right tabular-nums">{r.text ?? r.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
