'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Mic } from 'lucide-react';
import { JobProgress, RecentJobs, useJob, useStudioStatus, type Job } from '@/components/studio-bits';
import { Alert, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Select, Skeleton, Textarea, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export default function VoiceStudio() {
  const { orgId, companyId, company, can } = useSession();
  const status = useStudioStatus();
  const [text, setText] = useState('');
  const [voice, setVoice] = useState('');
  const [speed, setSpeed] = useState('0');
  const [name, setName] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [done, setDone] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const job = useJob(orgId, jobId, setDone);
  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const voices = status.data?.voices ?? [];
  const make = async () => {
    setBusy(true); setDone(null);
    try { setJobId((await api<{ jobId: string }>(`/orgs/${orgId}/workspaces/${companyId}/voice`, { body: { text, voice: voice || voices[0]?.id || '', speed: Number(speed), name: name.trim() || undefined } })).jobId); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const audio = done?.status === 'done' ? done.result?.audio : null;
  const urdu = voices.some((v) => v.language.startsWith('ur'));
  return (
    <div className="space-y-6">
      <PageHeader title="Voice Studio" description={`Voiceovers for ${company.name}'s videos, made with a computer voice installed on this machine. Free, and the text never leaves this computer.`} />
      {!status.data ? <Skeleton className="h-10" /> : !voices.length
        ? <Alert tone="red" title="No computer voice is installed">Install a speech voice in Windows settings (Time & language, Speech), then reload this page.</Alert>
        : !urdu && <Alert tone="amber" title="Only these languages for now">This computer has {[...new Set(voices.map((v) => v.language))].join(', ')} voices. For an Urdu voice, add one in Windows settings (Time & language, Speech) if Windows offers it, or ask for a paid speech service to be connected.</Alert>}
      <Alert title="Voice cloning is off">Orbit does not copy anyone's voice. It would only be added with the owner's recorded consent.</Alert>
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Script" description="Write what should be said. Short sentences sound best." />
          <div className="px-5 pb-5">
          <Field label="Text to read"><Textarea rows={10} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Welcome to Healthrix. Today we share three tips…" /></Field>
          <p className="mt-1 text-xs text-zinc-500">{text.length} / 5000 characters · about {Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 2.5))} seconds</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Voice"><Select value={voice} onChange={(e) => setVoice(e.target.value)}>{voices.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.language})</option>)}</Select></Field>
            <Field label="Speed"><Select value={speed} onChange={(e) => setSpeed(e.target.value)}><option value="-2">Slow</option><option value="0">Normal</option><option value="2">Fast</option></Select></Field>
            <Field label="File name (optional)"><Input maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          </div>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Make the voiceover" description="Saved in Media as an audio file. Add it to a video in Video Studio." />
            <div className="px-5 pb-5">
            <Button className="w-full" disabled={!text.trim() || !voices.length || !can('media.upload')} loading={busy || (!!jobId && !done)} onClick={make}><Mic className="h-4 w-4" /> Make voiceover</Button>
            {jobId && <div className="mt-4"><JobProgress job={job} /></div>}
            {audio && (
              <div className="mt-4 space-y-2">
                <audio src={audio.url} controls className="w-full" />
                <div className="flex justify-between text-sm"><span className="truncate">{audio.filename}</span><Link href="/video" className="font-medium text-brand-700 underline dark:text-brand-300">Use in a video</Link></div>
              </div>
            )}
            </div>
          </Card>
          <RecentJobs types={['voice']} onOpen={(j) => { setJobId(j.id); setDone(j); }} />
        </div>
      </div>
    </div>
  );
}
