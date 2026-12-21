'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus, Smartphone, Trash2 } from 'lucide-react';
import { type Asset } from '@/components/media-picker';
import { ChooseMedia, JobProgress, LANGUAGES, RecentJobs, useJob, useStudioStatus, VideoResult, type Job } from '@/components/studio-bits';
import { Alert, Button, Card, CardHeader, Empty, Field, IconButton, Input, PageHeader, Segmented, Select, Skeleton, Switch, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

interface Clip { start: string; end: string; title: string }

export default function ReelsPage() {
  const { orgId, companyId, company, can } = useSession();
  const status = useStudioStatus();
  const [video, setVideo] = useState<Asset | null>(null);
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [count, setCount] = useState('3');
  const [seconds, setSeconds] = useState('30');
  const [clips, setClips] = useState<Clip[]>([{ start: '', end: '', title: '' }]);
  const [frame, setFrame] = useState<'9:16' | '1:1' | '4:5'>('9:16');
  const [fit, setFit] = useState<'crop' | 'blur'>('blur');
  const [captions, setCaptions] = useState(true);
  const [language, setLanguage] = useState('');
  const [cut, setCut] = useState(true);
  const [logo, setLogo] = useState<Asset | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [done, setDone] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const job = useJob(orgId, jobId, setDone);
  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const speech = !!status.data?.speechToText;
  const make = async () => {
    if (!video) return;
    setBusy(true); setDone(null);
    try {
      const manual = clips.filter((c) => c.end).map((c) => ({ start: Number(c.start) || 0, end: Number(c.end), title: c.title.trim() || undefined }));
      if (mode === 'manual' && !manual.length) throw new Error('Give at least one clip with an end time');
      const body = { mediaId: video.id, count: Number(count), seconds: Number(seconds), clips: mode === 'manual' ? manual : undefined, captions: captions && speech, language: language || undefined, frame, fit, cutSilences: cut, logoId: logo?.id };
      setJobId((await api<{ jobId: string }>(`/orgs/${orgId}/workspaces/${companyId}/video/shorts`, { body })).jobId);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const made: { video: Asset; start: number; end: number }[] = done?.status === 'done' ? done.result?.clips ?? [] : [];
  return (
    <div className="space-y-6">
      <PageHeader title="Reels & Shorts" description={`Short vertical clips from a long video for ${company.name}. Orbit finds the liveliest whole sentences, or you choose the moments.`} />
      {status.data && !speech && <Alert tone="amber" title="Finding moments by itself needs speech to text">The media service is not running. Start Orbit with start.bat, or choose the clip times yourself.</Alert>}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Long video" />
          <div className="px-5 pb-5">
          <ChooseMedia workspaceId={companyId} kind="video" value={video} onChange={setVideo} label="Choose a video" />
          {video && <video key={video.id} src={(video as any).url} controls preload="metadata" className="mt-4 max-h-[300px] w-full rounded-lg bg-black" />}
          <div className="mt-6 space-y-4">
            <Field label="Moments"><Segmented label="Moments" value={mode} onChange={setMode} options={[{ id: 'auto', label: 'Orbit finds them' }, { id: 'manual', label: 'I choose the times' }]} /></Field>
            {mode === 'auto' ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="How many clips"><Select value={count} onChange={(e) => setCount(e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</Select></Field>
                <Field label="About how long"><Select value={seconds} onChange={(e) => setSeconds(e.target.value)}>{[15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} seconds</option>)}</Select></Field>
              </div>
            ) : (
              <div className="space-y-2">
                {clips.map((c, i) => (
                  <div key={i} className="grid grid-cols-[80px_80px_1fr_auto] items-end gap-2">
                    <Field label="Start (s)"><Input inputMode="decimal" value={c.start} onChange={(e) => setClips(clips.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} /></Field>
                    <Field label="End (s)"><Input inputMode="decimal" value={c.end} onChange={(e) => setClips(clips.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} /></Field>
                    <Field label="Title on the clip"><Input maxLength={120} value={c.title} onChange={(e) => setClips(clips.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} /></Field>
                    <IconButton label="Remove this clip" onClick={() => setClips(clips.filter((_, j) => j !== i))} disabled={clips.length === 1}><Trash2 className="h-4 w-4" /></IconButton>
                  </div>
                ))}
                {clips.length < 5 && <Button variant="ghost" size="sm" onClick={() => setClips([...clips, { start: '', end: '', title: '' }])}><Plus className="h-4 w-4" /> Add a clip</Button>}
              </div>
            )}
            <Field label="Shape"><Segmented label="Shape" value={frame} onChange={setFrame} options={[{ id: '9:16', label: '9:16' }, { id: '1:1', label: '1:1' }, { id: '4:5', label: '4:5' }]} /></Field>
            <Field label="Fill the shape"><Segmented label="Fill the shape" value={fit} onChange={setFit} options={[{ id: 'blur', label: 'Whole video, blurred sides' }, { id: 'crop', label: 'Crop to fill' }]} /></Field>
            <Switch checked={captions && speech} onChange={setCaptions} disabled={!speech} label="Big captions in the middle" />
            {captions && speech && <Field label="Spoken language"><Select value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>}
            <Switch checked={cut} onChange={setCut} label="Cut out pauses" />
            <Field label="Logo (optional)"><ChooseMedia workspaceId={companyId} kind="image" value={logo} onChange={setLogo} label="Choose a logo" optional /></Field>
          </div>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Make the clips" description="Each clip is saved in Media as its own video." />
            <div className="px-5 pb-5">
            <Button className="w-full" disabled={!video || !can('media.upload') || !status.data?.video || (mode === 'auto' && !speech)} loading={busy || (!!jobId && !done)} onClick={make}><Smartphone className="h-4 w-4" /> Make clips</Button>
            {jobId && <div className="mt-4"><JobProgress job={job} /></div>}
            </div>
          </Card>
          <RecentJobs types={['video.shorts']} onOpen={(j) => { setJobId(j.id); setDone(j); }} />
        </div>
      </div>
      {made.length > 0 && (
        <Card>
          <CardHeader title={`${made.length} clip${made.length > 1 ? 's' : ''} ready`} description="Check each one before you post it." />
          <div className="px-5 pb-5">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {made.map((c) => <VideoResult key={c.video.id} asset={c.video} label={`From ${Math.round(c.start)}s to ${Math.round(c.end)}s`} />)}
          </div>
          </div>
        </Card>
      )}
      {status.data === null && <Skeleton className="h-8" />}
    </div>
  );
}
