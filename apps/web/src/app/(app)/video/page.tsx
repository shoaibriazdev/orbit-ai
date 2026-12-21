'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Captions, Clapperboard, Scissors, Sparkles } from 'lucide-react';
import { type Asset } from '@/components/media-picker';
import { ChooseMedia, JobProgress, LANGUAGES, RecentJobs, useJob, useStudioStatus, VideoResult, type Job } from '@/components/studio-bits';
import { Alert, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Segmented, Select, Skeleton, Switch, Textarea, toastError } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

type Frame = 'original' | '9:16' | '1:1' | '4:5' | '16:9';

export default function VideoStudio() {
  const { orgId, companyId, company, can, org } = useSession();
  const [wish, setWish] = useState('');
  const status = useStudioStatus();
  const [video, setVideo] = useState<Asset | null>(null);
  const [frame, setFrame] = useState<Frame>('original');
  const [fit, setFit] = useState<'crop' | 'blur'>('crop');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [cut, setCut] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [language, setLanguage] = useState('');
  const [position, setPosition] = useState<'bottom' | 'middle'>('bottom');
  const [speed, setSpeed] = useState('1');
  const [title, setTitle] = useState('');
  const [logo, setLogo] = useState<Asset | null>(null);
  const [music, setMusic] = useState<Asset | null>(null);
  const [musicVolume, setMusicVolume] = useState('0.15');
  const [voiceover, setVoiceover] = useState<Asset | null>(null);
  const [mute, setMute] = useState(false);
  const [fade, setFade] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [done, setDone] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const job = useJob(orgId, jobId, setDone);

  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const base = `/orgs/${orgId}/workspaces/${companyId}`;
  const make = async () => {
    if (!video) return;
    setBusy(true); setDone(null);
    try {
      const body = {
        mediaId: video.id, frame, fit, cutSilences: cut, speed: Number(speed), mute, fade,
        trim: start || end ? { start: Number(start) || 0, ...(end ? { end: Number(end) } : {}) } : undefined,
        captions: captions ? { language: language || undefined, position, size: frame === '9:16' ? 'large' : 'medium' } : false,
        title: title.trim() ? { text: title.trim(), seconds: 3 } : undefined,
        logo: logo ? { mediaId: logo.id } : undefined,
        music: music ? { mediaId: music.id, volume: Number(musicVolume) } : undefined,
        voiceover: voiceover ? { mediaId: voiceover.id } : undefined,
      };
      setJobId((await api<{ jobId: string }>(`${base}/video/edit`, { body })).jobId);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const result = done?.status === 'done' ? done.result : null;
  return (
    <div className="space-y-6">
      <PageHeader title="Video Studio" description={`Cut, caption and reframe videos for ${company.name}. Everything runs on this computer; the original file is never changed.`} />
      {!status.data ? <Skeleton className="h-10" /> : !status.data.video
        ? <Alert tone="red" title="FFmpeg is not installed">Video editing needs FFmpeg on the computer that runs Orbit.</Alert>
        : !status.data.speechToText && <Alert tone="amber" title="Captions are off for now">Speech to text runs in Orbit's media service, which is not running. Start Orbit with start.bat. Everything else works.</Alert>}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="1. Choose a video" description="From Media, or upload one." />
          <div className="px-5 pb-5">
          <ChooseMedia workspaceId={companyId} kind="video" value={video} onChange={setVideo} label="Choose a video" />
          {video && <video key={video.id} src={(video as any).url} controls preload="metadata" className="mt-4 max-h-[360px] w-full rounded-lg bg-black" />}
          {video?.metadata?.durationSec && <p className="mt-2 text-xs text-zinc-500">Length: {Math.round(video.metadata.durationSec)} seconds</p>}

          <h3 className="mt-6 font-medium">2. What to change</h3>
          <div className="mt-3 space-y-4">
            <Field label="Shape">
              <Segmented label="Shape" value={frame} onChange={setFrame} options={[{ id: 'original', label: 'As it is' }, { id: '9:16', label: '9:16 Reel' }, { id: '1:1', label: '1:1 Square' }, { id: '4:5', label: '4:5 Feed' }, { id: '16:9', label: '16:9 Wide' }]} />
            </Field>
            {frame !== 'original' && <Field label="Fill the shape"><Segmented label="Fill the shape" value={fit} onChange={setFit} options={[{ id: 'crop', label: 'Crop to fill' }, { id: 'blur', label: 'Whole video, blurred sides' }]} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start at (seconds)"><Input inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0" /></Field>
              <Field label="End at (seconds)"><Input inputMode="decimal" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="the end" /></Field>
            </div>
            <Switch checked={cut} onChange={setCut} label="Cut out pauses" hint="Removes silent gaps between sentences." />
            <Switch checked={captions} onChange={setCaptions} disabled={!status.data?.speechToText} label="Add captions" hint="Orbit listens to the speech on this computer and writes the words on the video. A captions file is saved too." />
            {captions && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Spoken language"><Select value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
                <Field label="Captions place"><Select value={position} onChange={(e) => setPosition(e.target.value as 'bottom' | 'middle')}><option value="bottom">Bottom</option><option value="middle">Middle</option></Select></Field>
              </div>
            )}
            <Field label="Title at the start (optional)"><Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: 3 tips for clean claims" /></Field>
            <Field label="Speed"><Select value={speed} onChange={(e) => setSpeed(e.target.value)}>{['0.75', '1', '1.1', '1.25', '1.5'].map((s) => <option key={s} value={s}>{s}×</option>)}</Select></Field>
            <Field label="Logo (optional)"><ChooseMedia workspaceId={companyId} kind="image" value={logo} onChange={setLogo} label="Choose a logo" optional /></Field>
            <Field label="Background music (optional)" hint="Use music you have the right to use.">
              <ChooseMedia workspaceId={companyId} kind="audio" value={music} onChange={setMusic} label="Choose music" optional />
              {music && <Select className="mt-2" value={musicVolume} onChange={(e) => setMusicVolume(e.target.value)} aria-label="Music volume"><option value="0.08">Very quiet</option><option value="0.15">Quiet</option><option value="0.3">Medium</option><option value="0.6">Loud</option></Select>}
            </Field>
            <Field label="Voiceover (optional)" hint={<>Make one in <Link className="underline" href="/voice">Voice Studio</Link>.</>}><ChooseMedia workspaceId={companyId} kind="audio" value={voiceover} onChange={setVoiceover} label="Choose a voiceover" optional /></Field>
            <Switch checked={mute} onChange={setMute} label="Remove the video's own sound" />
            <Switch checked={fade} onChange={setFade} label="Fade in and out" />
          </div>
          </div>
        </Card>
        <div className="space-y-6">
          {org?.role === 'owner' && (
            <Card>
              <CardHeader title="Or tell the AI Assistant" description="Write how you want the video, in your own words. The assistant looks at it, plans the edit and makes it." />
              <div className="px-5 pb-5">
                <Textarea aria-label="How to edit the video" rows={4} maxLength={2000} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Reel bana do, pehle 5 second kaat do, umm aaa hata do, Urdu captions aur shuru mein title" />
                <Button className="mt-3 w-full" variant="ai" disabled={!video || !wish.trim()} onClick={() => window.dispatchEvent(new CustomEvent('orbit-assistant', { detail: { text: `[Attached video: ${video!.filename}, mediaId ${video!.id}]\n${wish.trim()}` } }))}>
                  <Sparkles className="h-4 w-4" /> Send to the AI Assistant
                </Button>
                {!video && <p className="mt-2 text-xs text-zinc-500">Choose a video first.</p>}
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="3. Make it" description="A new file is saved in Media." />
            <div className="px-5 pb-5">
            <Button className="w-full" disabled={!video || !can('media.upload') || !status.data?.video} loading={busy || (!!jobId && !done)} onClick={make}><Scissors className="h-4 w-4" /> Make the video</Button>
            {!can('media.upload') && <p className="mt-2 text-xs text-zinc-500">Your role cannot make files.</p>}
            {jobId && <div className="mt-4"><JobProgress job={job} /></div>}
            {result?.video && <div className="mt-4"><VideoResult asset={result.video} /></div>}
            {result?.captions && <p className="mt-2 flex items-center gap-1.5 text-sm"><Captions className="h-4 w-4" /> Captions file saved: {result.captions.filename}</p>}
            {result?.transcript && <details className="mt-2 text-sm"><summary className="cursor-pointer">What was said</summary><p className="mt-1 whitespace-pre-wrap text-zinc-600 dark:text-zinc-300">{result.transcript}</p></details>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Short clips" description="Turn a long video into Reels and Shorts." />
            <div className="px-5 pb-5">
            <Link href="/reels"><Button variant="secondary" className="w-full"><Clapperboard className="h-4 w-4" /> Open Reels & Shorts</Button></Link>
            </div>
          </Card>
          <RecentJobs types={['video.edit', 'video.transcribe']} onOpen={(j) => { setJobId(j.id); setDone(j); }} />
        </div>
      </div>
    </div>
  );
}
