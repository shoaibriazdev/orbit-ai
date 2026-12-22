import { execFile, spawn } from 'node:child_process';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { env } from '../env';

/**
 * Video editing on this machine with FFmpeg. Speech to text runs in Orbit's own media service,
 * so a video's sound never leaves the machine. Nothing here sends media to an outside service.
 */

const run = promisify(execFile);

export const FRAMES = { original: null, '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080] } as const;
export type Frame = keyof typeof FRAMES;

const SPAN = z.object({ start: z.number().min(0), end: z.number().positive() }).refine((s) => s.end > s.start, 'end must be after start');
const COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #FFFFFF');
export const FILLERS = ['um', 'umm', 'uh', 'uhh', 'erm', 'er', 'ah', 'hmm', 'mm', 'aa', 'aaa'];

export const EDIT = z.object({
  trim: z.object({ start: z.number().min(0).default(0), end: z.number().positive().optional() }).optional(),
  /** Parts of the original to keep, in this order (seconds in the original). Replaces trim. */
  keep: z.array(SPAN).min(1).max(60).optional(),
  /** Parts of the original to cut out (seconds in the original). */
  cut: z.array(SPAN).max(60).optional(),
  cutSilences: z.boolean().default(false),
  /** Spoken words to cut out, found with speech to text. fillers adds um, uh, erm and the like. */
  removeWords: z.object({ fillers: z.boolean().default(true), words: z.array(z.string().trim().min(1).max(40)).max(30).default([]), language: z.string().max(8).optional() }).optional(),
  captions: z.union([z.literal(false), z.object({
    language: z.string().max(8).optional(), position: z.enum(['bottom', 'middle', 'top']).default('bottom'), size: z.enum(['small', 'medium', 'large']).default('medium'),
    color: COLOR.default('#FFFFFF'),
    /** Your own caption lines (seconds in the original), for example a translation. Used instead of speech to text. */
    lines: z.array(z.object({ start: z.number().min(0), end: z.number().positive(), text: z.string().trim().min(1).max(200) })).max(2000).optional(),
  })]).default(false),
  /** Words on the video (seconds in the finished video). */
  texts: z.array(z.object({
    text: z.string().trim().min(1).max(200), start: z.number().min(0).default(0), end: z.number().positive().optional(),
    position: z.enum(['top', 'middle', 'bottom']).default('top'), size: z.enum(['small', 'medium', 'large']).default('medium'), color: COLOR.default('#FFFFFF'), box: z.boolean().default(true),
  })).max(20).default([]),
  color: z.object({ brightness: z.number().min(-0.4).max(0.4).default(0), contrast: z.number().min(0.5).max(2).default(1), saturation: z.number().min(0).max(3).default(1), look: z.enum(['none', 'warm', 'cool', 'black-and-white', 'vivid', 'vintage']).default('none') }).optional(),
  zoom: z.object({ amount: z.number().min(1).max(3), x: z.number().min(0).max(1).default(0.5), y: z.number().min(0).max(1).default(0.5) }).optional(),
  rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  mirror: z.boolean().default(false),
  stabilize: z.boolean().default(false),
  sharpen: z.boolean().default(false),
  cleanSound: z.boolean().default(false),
  endText: z.object({ text: z.string().trim().min(1).max(120), seconds: z.number().min(1).max(10).default(3) }).optional(),
  frame: z.enum(Object.keys(FRAMES) as [Frame, ...Frame[]]).default('original'),
  fit: z.enum(['crop', 'blur']).default('crop'),
  speed: z.number().min(0.5).max(2).default(1),
  mute: z.boolean().default(false),
  volume: z.number().min(0).max(2).default(1),
  music: z.object({ mediaId: z.string().uuid(), volume: z.number().min(0).max(1).default(0.15) }).optional(),
  voiceover: z.object({ mediaId: z.string().uuid(), volume: z.number().min(0).max(2).default(1) }).optional(),
  logo: z.object({ mediaId: z.string().uuid(), position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']).default('top-right'), size: z.number().min(0.05).max(0.4).default(0.15) }).optional(),
  title: z.object({ text: z.string().trim().min(1).max(120), seconds: z.number().min(1).max(10).default(3) }).optional(),
  fade: z.boolean().default(false),
  name: z.string().trim().max(120).optional(),
});
export type EditSpec = z.infer<typeof EDIT>;

export interface Probe { duration: number; width: number; height: number; hasAudio: boolean; hasVideo: boolean }
export async function probe(path: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', path], { timeout: 60_000 });
  const j = JSON.parse(stdout);
  const v = (j.streams ?? []).find((s: any) => s.codec_type === 'video');
  return { duration: Number(j.format?.duration) || 0, width: v?.width ?? 0, height: v?.height ?? 0, hasVideo: !!v, hasAudio: (j.streams ?? []).some((s: any) => s.codec_type === 'audio') };
}

export async function ffmpegAvailable(): Promise<boolean> {
  try { await run('ffmpeg', ['-version'], { timeout: 10_000 }); return true; } catch { return false; }
}

// ---------- Speech to text ----------
export interface Word { start: number; end: number; text: string }
export interface Segment { start: number; end: number; text: string; words: Word[] }
export async function transcribe(path: string, language?: string): Promise<{ language: string; segments: Segment[] }> {
  let res: Response;
  try {
    res = await fetch(`${env().mediaServiceUrl}/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, language: language || null }), signal: AbortSignal.timeout(3_600_000) });
  } catch {
    throw new Error('Speech to text is not running. Start Orbit with start.bat so the media service runs.');
  }
  if (!res.ok) throw new Error(`Speech to text failed: ${((await res.json().catch(() => ({}))) as any).detail ?? res.status}`);
  return res.json() as Promise<{ language: string; segments: Segment[] }>;
}
export async function transcriptionAvailable(): Promise<boolean> {
  try { const r = await fetch(`${env().mediaServiceUrl}/health`, { signal: AbortSignal.timeout(3000) }); return r.ok && !!((await r.json()) as any)?.libraries?.fasterWhisper; } catch { return false; }
}

// ---------- Timeline ----------
/** Spoken parts of a clip, from FFmpeg's silence detection, with short handles kept around pauses. */
export async function speechRanges(path: string, from: number, to: number): Promise<[number, number][]> {
  const { stderr } = await run('ffmpeg', ['-nostdin', '-hide_banner', '-ss', String(from), '-to', String(to), '-i', path, '-vn', '-af', 'silencedetect=n=-38dB:d=0.6', '-f', 'null', '-'], { timeout: 1_800_000, maxBuffer: 5e7 });
  const ranges: [number, number][] = [];
  let cursor = 0;
  for (const m of stderr.matchAll(/silence_(start|end): ([0-9.e+-]+)/g)) {
    const t = Number(m[2]);
    if (m[1] === 'start') { if (t > cursor + 0.08) ranges.push([cursor, t + 0.12]); } else cursor = Math.max(cursor, t - 0.12);
  }
  const len = to - from;
  if (len > cursor + 0.15) ranges.push([cursor, len]);
  const out = ranges.map(([a, b]) => [from + Math.max(0, a), from + Math.min(len, b)] as [number, number]).filter(([a, b]) => b - a >= 0.1);
  return out.length ? out : [[from, to]];
}

/** The parts of the original to use, before pauses and words are taken out. */
export function baseRanges(spec: EditSpec, duration: number): [number, number][] {
  const clamp = (n: number) => Math.max(0, Math.min(duration, n));
  let ranges: [number, number][] = spec.keep?.length
    ? spec.keep.map((k) => [clamp(k.start), clamp(k.end)] as [number, number])
    : [[clamp(Math.min(spec.trim?.start ?? 0, duration - 0.5)), clamp(spec.trim?.end ?? duration)]];
  if (spec.cut?.length) ranges = subtract(ranges, spec.cut.map((c) => [c.start, c.end] as [number, number]));
  return ranges.filter(([a, b]) => b - a >= 0.1);
}

/** Takes holes out of time ranges, keeping the ranges' order. */
export function subtract(ranges: [number, number][], holes: [number, number][]): [number, number][] {
  const sorted = [...holes].sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of ranges) {
    let cur = a;
    for (const [h0, h1] of sorted) {
      if (h1 <= cur || h0 >= b) continue;
      if (h0 > cur) out.push([cur, h0]);
      cur = Math.max(cur, h1);
    }
    if (b > cur) out.push([cur, b]);
  }
  return out.filter(([x, y]) => y - x >= 0.08);
}

/** Times of spoken words to cut: fillers and any words asked for, matched whole and without punctuation. */
export function wordHoles(segments: Segment[], words: string[], fillers: boolean): [number, number][] {
  const norm = (w: string) => w.toLowerCase().normalize('NFKC').replace(/[\p{P}\p{S}]/gu, '').trim();
  const wanted = new Set([...words.map(norm), ...(fillers ? FILLERS : [])].filter(Boolean));
  const holes: [number, number][] = [];
  for (const s of segments) for (const w of s.words ?? []) if (wanted.has(norm(w.text))) holes.push([w.start - 0.03, w.end + 0.03]);
  return holes;
}

const stamp = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** Captions on the edited timeline: words inside the kept ranges, in groups of a few words. */
export function captionsSrt(segments: Segment[], keep: [number, number][], speed = 1): string {
  const cues: { a: number; b: number; text: string }[] = [];
  let offset = 0;
  for (const [lo, hi] of keep) {
    let group: Word[] = [];
    const flush = () => {
      if (!group.length) return;
      cues.push({ a: (offset + group[0].start - lo) / speed, b: (offset + group[group.length - 1].end - lo) / speed, text: group.map((w) => w.text).join(' ') });
      group = [];
    };
    for (const s of segments) {
      const words = s.words?.length ? s.words : [{ start: s.start, end: s.end, text: s.text }];
      for (const w of words) {
        const a = Math.max(lo, w.start), b = Math.min(hi, w.end);
        if (b <= a || !w.text.trim()) continue;
        group.push({ start: a, end: b, text: w.text.trim() });
        if (group.length >= 5 || /[.!?،۔]$/.test(w.text) || group[group.length - 1].end - group[0].start > 2.4) flush();
      }
      flush();
    }
    offset += hi - lo;
  }
  return cues.map((c, i) => `${i + 1}\n${stamp(c.a)} --> ${stamp(Math.max(c.b, c.a + 0.3))}\n${c.text}\n`).join('\n');
}

// ---------- Rendering ----------
function font(): string | null {
  for (const f of ['C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf']) if (existsSync(f)) return f;
  return null;
}

/** Runs FFmpeg in a folder, reporting progress from 0 to 1. */
export function ffmpeg(dir: string, args: string[], seconds: number, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-nostdin', '-hide_banner', '-y', '-v', 'error', '-progress', 'pipe:1', ...args], { cwd: dir, windowsHide: true });
    let err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 3_600_000);
    p.stdout.on('data', (b: Buffer) => {
      const m = /out_time_us=(\d+)/.exec(b.toString());
      if (m && seconds > 0) onProgress?.(Math.min(1, Number(m[1]) / 1e6 / seconds));
    });
    p.stderr.on('data', (b: Buffer) => { err = (err + b.toString()).slice(-2000); });
    p.on('error', (e) => { clearTimeout(timer); reject(new Error((e as any).code === 'ENOENT' ? 'FFmpeg is not installed on this computer' : e.message)); });
    p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`The video could not be made: ${err.trim().split('\n').pop() ?? code}`)); });
  });
}

export interface RenderInput {
  dir: string;
  source: string;
  info: Probe;
  spec: EditSpec;
  keep: [number, number][];
  srt?: string;
  music?: string;
  voiceover?: string;
  logo?: string;
  onProgress?: (p: number) => void;
}

/** Builds one FFmpeg command for the whole edit. Returns the output file name and its length. */
export async function render(r: RenderInput): Promise<{ file: string; duration: number; width: number; height: number }> {
  const { spec, info, keep } = r;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const target = FRAMES[spec.frame];
  const scale = Math.min(1, 1920 / Math.max(info.width, info.height));
  const turned = spec.rotate === 90 || spec.rotate === 270;
  const srcW = turned ? info.height : info.width, srcH = turned ? info.width : info.height;
  const [W, H] = target ?? [even(srcW * scale), even(srcH * scale)];
  const total = keep.reduce((s, [a, b]) => s + b - a, 0) / spec.speed;
  const inputs = ['-i', r.source];
  const f: string[] = [];
  const useAudio = info.hasAudio && !spec.mute;

  // 1. Keep the chosen parts and join them
  keep.forEach(([a, b], i) => {
    f.push(`[0:v]trim=${a.toFixed(3)}:${b.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    if (useAudio) f.push(`[0:a]atrim=${a.toFixed(3)}:${b.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
  });
  f.push(`${keep.map((_, i) => `[v${i}]${useAudio ? `[a${i}]` : ''}`).join('')}concat=n=${keep.length}:v=1:a=${useAudio ? 1 : 0}[vj]${useAudio ? '[aj]' : ''}`);
  // 2. Turn, mirror, steady, zoom, then speed
  const pre: string[] = [];
  if (spec.rotate === 90) pre.push('transpose=1');
  if (spec.rotate === 180) pre.push('hflip,vflip');
  if (spec.rotate === 270) pre.push('transpose=2');
  if (spec.mirror) pre.push('hflip');
  if (spec.stabilize) pre.push('deshake');
  if (spec.zoom && spec.zoom.amount > 1) {
    const z = spec.zoom.amount;
    pre.push(`crop=trunc(iw/${z}/2)*2:trunc(ih/${z}/2)*2:(iw-iw/${z})*${spec.zoom.x}:(ih-ih/${z})*${spec.zoom.y}`);
  }
  f.push(`[vj]${pre.length ? pre.join(',') + ',' : ''}setpts=PTS/${spec.speed}[vs]`);
  if (useAudio) f.push(`[aj]atempo=${spec.speed},volume=${spec.volume}${spec.cleanSound ? ',highpass=f=80,afftdn=nf=-25' : ''}[as]`);
  // 3. Frame size
  if (spec.fit === 'blur' && target) {
    f.push(`[vs]split[bg0][fg0]`, `[bg0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=25:5[bg]`,
      `[fg0]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg]`, `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30[vf]`);
  } else {
    f.push(`[vs]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=30[vf]`);
  }
  let v = 'vf';
  // Colour
  const looks: Record<string, string> = { warm: 'colorbalance=rs=0.08:bs=-0.08', cool: 'colorbalance=rs=-0.06:bs=0.08', 'black-and-white': 'hue=s=0', vivid: 'eq=saturation=1.35:contrast=1.08', vintage: 'curves=preset=vintage' };
  const col: string[] = [];
  if (spec.color && (spec.color.brightness || spec.color.contrast !== 1 || spec.color.saturation !== 1)) col.push(`eq=brightness=${spec.color.brightness}:contrast=${spec.color.contrast}:saturation=${spec.color.saturation}`);
  if (spec.color && spec.color.look !== 'none') col.push(looks[spec.color.look]);
  if (spec.sharpen) col.push('unsharp=5:5:0.8');
  if (col.length) { f.push(`[${v}]${col.join(',')}[vcol]`); v = 'vcol'; }
  // 4. Logo
  if (r.logo) {
    inputs.push('-i', r.logo);
    const lw = even(W * (spec.logo?.size ?? 0.15));
    const m = Math.round(Math.min(W, H) * 0.04);
    const pos = { 'top-left': `${m}:${m}`, 'top-right': `W-w-${m}:${m}`, 'bottom-left': `${m}:H-h-${m}`, 'bottom-right': `W-w-${m}:H-h-${m}` }[spec.logo?.position ?? 'top-right'];
    f.push(`[${countInputs(inputs) - 1}:v]scale=${lw}:-1[logo]`, `[${v}][logo]overlay=${pos}[vl]`);
    v = 'vl';
  }
  // 5. Captions and title (text files sit in the work folder, so no paths need escaping)
  const fontFile = font();
  if (fontFile) await copyFile(fontFile, join(r.dir, 'font.ttf'));
  if (r.srt) {
    await writeFile(join(r.dir, 'captions.srt'), r.srt, 'utf8');
    const size = { small: 0.035, medium: 0.045, large: 0.06 }[spec.captions ? spec.captions.size : 'medium'];
    const fs = Math.round(H * size * (288 / H)); // libass uses a 288-line script by default
    const hex = (spec.captions ? spec.captions.color : '#FFFFFF').slice(1);
    const ass = `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`.toUpperCase(); // libass colours are blue, green, red
    // FFmpeg reads these SubRip styles with the old SSA numbers: 2 bottom, 10 middle, 6 top
    const align = { bottom: 2, middle: 10, top: 6 }[spec.captions ? spec.captions.position : 'bottom'];
    const style = `FontName=Arial,FontSize=${Math.max(8, fs)},Bold=1,PrimaryColour=${ass},OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=0,Alignment=${align},MarginV=${Math.round(288 * 0.08)}`;
    f.push(`[${v}]subtitles=captions.srt:fontsdir=.:force_style='${style}'[vc]`);
    v = 'vc';
  }
  if (spec.title && fontFile) {
    await writeFile(join(r.dir, 'title.txt'), spec.title.text, 'utf8');
    f.push(`[${v}]drawtext=fontfile=font.ttf:textfile=title.txt:fontcolor=white:fontsize=${Math.round(H * 0.055)}:box=1:boxcolor=black@0.55:boxborderw=${Math.round(H * 0.02)}:x=(w-text_w)/2:y=h*0.12:enable='lt(t,${spec.title.seconds})'[vt]`);
    v = 'vt';
  }
  // Words on the video, and words at the end
  const overlays = [...spec.texts.map((t) => ({ ...t, end: t.end ?? total })),
    ...(spec.endText ? [{ text: spec.endText.text, start: Math.max(0, total - spec.endText.seconds), end: total, position: 'middle' as const, size: 'large' as const, color: '#FFFFFF', box: true }] : [])];
  if (overlays.length && fontFile) {
    const parts: string[] = [];
    for (const [i, t] of overlays.entries()) {
      await writeFile(join(r.dir, `text${i}.txt`), t.text, 'utf8');
      const size = Math.round(H * { small: 0.035, medium: 0.05, large: 0.07 }[t.size]);
      const y = { top: 'h*0.1', middle: '(h-text_h)/2', bottom: 'h*0.85-text_h' }[t.position];
      parts.push(`drawtext=fontfile=font.ttf:textfile=text${i}.txt:text_shaping=1:fontcolor=0x${t.color.slice(1)}:fontsize=${size}:${t.box ? `box=1:boxcolor=black@0.5:boxborderw=${Math.round(size * 0.35)}:` : 'borderw=3:bordercolor=black:'}x=(w-text_w)/2:y=${y}:enable='between(t,${t.start.toFixed(2)},${t.end.toFixed(2)})'`);
    }
    f.push(`[${v}]${parts.join(',')}[vtx]`);
    v = 'vtx';
  }
  // 6. Fades
  if (spec.fade && total > 2) {
    f.push(`[${v}]fade=t=in:st=0:d=0.5,fade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5[vd]`);
    v = 'vd';
  }
  f.push(`[${v}]format=yuv420p[vout]`);

  // Sound: the clip's own sound, a voiceover and quiet music, mixed and evened out
  const mix: string[] = [];
  if (useAudio) mix.push('as');
  if (r.voiceover) {
    inputs.push('-i', r.voiceover);
    f.push(`[${countInputs(inputs) - 1}:a]volume=${spec.voiceover?.volume ?? 1},apad[vo]`);
    mix.push('vo');
  }
  if (r.music) {
    inputs.push('-stream_loop', '-1', '-i', r.music);
    f.push(`[${countInputs(inputs) - 1}:a]volume=${spec.music?.volume ?? 0.15}[mu]`);
    mix.push('mu');
  }
  let audio: string | null = null;
  if (mix.length) {
    const fadeA = spec.fade && total > 2 ? `,afade=t=in:st=0:d=0.5,afade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5` : '';
    f.push(`${mix.map((m) => `[${m}]`).join('')}${mix.length > 1 ? `amix=inputs=${mix.length}:duration=longest:normalize=0,` : ''}atrim=0:${total.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000${fadeA}[aout]`);
    audio = 'aout';
  }
  await writeFile(join(r.dir, 'graph.txt'), f.join(';\n'), 'utf8');
  await ffmpeg(r.dir, [...inputs, '-/filter_complex', 'graph.txt', '-map', '[vout]', ...(audio ? ['-map', `[${audio}]`, '-c:a', 'aac', '-b:a', '160k'] : []),
    '-t', total.toFixed(3), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', 'out.mp4'], total, r.onProgress);
  return { file: join(r.dir, 'out.mp4'), duration: total, width: W, height: H };
}

/** Still pictures from a video at the given times, each labelled with its time, joined into one JPEG sheet. */
export async function contactSheet(dir: string, path: string, times: number[]): Promise<Buffer> {
  const fontFile = font();
  if (fontFile) await copyFile(fontFile, join(dir, 'font.ttf'));
  const label = (t: number) => `${Math.floor(t / 60)}\\:${(t % 60).toFixed(1).padStart(4, '0')}`;
  for (const [i, t] of times.entries()) {
    const text = fontFile ? `,drawtext=fontfile=font.ttf:text='${label(t)}':fontsize=22:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=4:x=6:y=6` : '';
    await run('ffmpeg', ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-ss', t.toFixed(2), '-i', path, '-frames:v', '1', '-vf', `scale=320:320:force_original_aspect_ratio=decrease,pad=320:320:(ow-iw)/2:(oh-ih)/2:color=black${text}`, join(dir, `f${String(i).padStart(2, '0')}.jpg`)], { cwd: dir, timeout: 60_000, windowsHide: true });
  }
  const cols = Math.min(4, times.length), rows = Math.ceil(times.length / cols);
  await run('ffmpeg', ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-start_number', '0', '-i', 'f%02d.jpg', '-vf', `tile=${cols}x${rows}:padding=4:color=white`, '-frames:v', '1', '-q:v', '4', 'sheet.jpg'], { cwd: dir, timeout: 60_000, windowsHide: true });
  return readFile(join(dir, 'sheet.jpg'));
}

/** One picture, made smaller (longest side 1280) as a JPEG, so the assistant can look at it. */
export async function stillPicture(dir: string, path: string): Promise<Buffer> {
  await run('ffmpeg', ['-nostdin', '-hide_banner', '-v', 'error', '-y', '-i', path, '-frames:v', '1', '-vf', "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease", '-q:v', '4', 'look.jpg'], { cwd: dir, timeout: 60_000, windowsHide: true });
  return readFile(join(dir, 'look.jpg'));
}

/** Number of -i inputs in an argument list. */
function countInputs(args: string[]): number {
  return args.filter((a) => a === '-i').length;
}

/** Picks the best short moments from a transcript: whole sentences, lively speech, no overlaps. */
export function pickMoments(segments: Segment[], count: number, minLen: number, maxLen: number, duration: number): { start: number; end: number; text: string }[] {
  const found: { start: number; end: number; text: string; score: number }[] = [];
  for (let i = 0; i < segments.length; i++) {
    let j = i;
    while (j < segments.length - 1 && segments[j].end - segments[i].start < minLen) j++;
    const start = Math.max(0, segments[i].start - 0.2), end = Math.min(duration, segments[j].end + 0.3);
    if (end - start < Math.min(minLen, duration) * 0.6 || end - start > maxLen) continue;
    const text = segments.slice(i, j + 1).map((s) => s.text).join(' ');
    const words = text.split(/\s+/).filter(Boolean).length;
    const score = words / (end - start) + (/[?!]/.test(text) ? 0.6 : 0) + (/^[A-Z\u0600-\u06FF]/.test(segments[i].text) ? 0.2 : 0);
    found.push({ start, end, text, score });
  }
  const picked: typeof found = [];
  for (const m of found.sort((a, b) => b.score - a.score)) {
    if (picked.length >= count) break;
    if (picked.every((p) => m.end <= p.start || m.start >= p.end)) picked.push(m);
  }
  return picked.sort((a, b) => a.start - b.start).map(({ start, end, text }) => ({ start: Number(start.toFixed(2)), end: Number(end.toFixed(2)), text: text.slice(0, 300) }));
}

// ---------- Voice (computer voices on this machine) ----------
export interface Voice { id: string; name: string; language: string }
const isWindows = process.platform === 'win32';

export async function listVoices(): Promise<Voice[]> {
  try {
    if (isWindows) {
      const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        'Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Name + "|" + $_.VoiceInfo.Culture.Name }'], { timeout: 30_000, windowsHide: true });
      return stdout.split(/\r?\n/).filter(Boolean).map((l) => { const [name, lang] = l.split('|'); return { id: name, name, language: lang }; });
    }
    const { stdout } = await run('espeak-ng', ['--voices'], { timeout: 10_000 });
    return stdout.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p.length > 3).map((p) => ({ id: p[1], name: p[3], language: p[1] }));
  } catch {
    return [];
  }
}

/** Reads text aloud into a WAV file with a voice installed on this computer. The text is passed in a file, never in a command line. */
export async function speak(dir: string, text: string, voice: string, rate: number): Promise<string> {
  await writeFile(join(dir, 'text.txt'), text, 'utf8');
  const out = join(dir, 'voice.wav');
  if (isWindows) {
    const script = [
      'param($dir, $voice, $rate)',
      'Add-Type -AssemblyName System.Speech',
      '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
      'if ($voice) { $s.SelectVoice($voice) }',
      '$s.Rate = [int]$rate',
      '$s.SetOutputToWaveFile((Join-Path $dir "voice.wav"))',
      '$s.Speak([IO.File]::ReadAllText((Join-Path $dir "text.txt"), [Text.Encoding]::UTF8))',
      '$s.Dispose()',
    ].join('\n');
    await writeFile(join(dir, 'speak.ps1'), script, 'utf8');
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(dir, 'speak.ps1'), dir, voice, String(Math.round(rate))], { timeout: 600_000, windowsHide: true });
  } else {
    await run('espeak-ng', ['-v', voice || 'en', '-s', String(Math.round(175 + rate * 10)), '-f', join(dir, 'text.txt'), '-w', out], { timeout: 600_000 });
  }
  if (!existsSync(out)) throw new Error('The voice could not be made');
  return out;
}
