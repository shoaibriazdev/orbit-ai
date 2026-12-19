'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { buildCarousel, contrast, FONTS, TEMPLATES, themeFromBrand } from '@aisos/design';
import { MediaPicker } from '@/components/media-picker';
import { SlideView } from '@/components/studio/slide-view';
import { Alert, Badge, Button, Card, CardHeader, Empty, Field, IconButton, Input, PageHeader, Select, Skeleton, Textarea, toast, toastError } from '@/components/ui';
import { CompanyMark } from '@/components/company-mark';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

type Color = { name: string; hex: string };
interface Brand {
  tagline: string | null; description: string | null; voice: string | null; audience: string | null; colors: Color[]; fonts: string[]; languages: string[]; doSay: string[]; dontSay: string[]; contact: Record<string, string>; socialLinks: Record<string, string>;
  services: string[]; hashtags: string[]; ctas: string[]; styleNotes: string | null; designStyle: 'corporate' | 'authority' | 'news'; logoAssetId: string | null; logoLightAssetId: string | null; iconAssetId: string | null; logoUrl: string | null; logoLightUrl: string | null; iconUrl: string | null;
}
const EMPTY: Brand = { tagline: '', description: '', voice: '', audience: '', colors: [{ name: 'Primary', hex: '#2449ee' }, { name: 'Accent', hex: '#0d9488' }, { name: 'Dark', hex: '#0d1322' }], fonts: ['Plus Jakarta Sans', 'Inter'], languages: ['English'], doSay: [], dontSay: [], contact: {}, socialLinks: {}, services: [], hashtags: [], ctas: [], styleNotes: '', designStyle: 'corporate', logoAssetId: null, logoLightAssetId: null, iconAssetId: null, logoUrl: null, logoLightUrl: null, iconUrl: null };
const LISTS = [['services', 'Services'], ['ctas', 'Calls to action'], ['hashtags', 'Usual hashtags'], ['doSay', 'Always'], ['dontSay', 'Never say']] as const;
const CONTACT = [['phone', 'Phone'], ['email', 'Email'], ['handle', 'Name shown on slides'], ['address', 'Address'], ['hours', 'Opening hours']] as const;
const SOCIAL = ['facebook', 'instagram', 'linkedin', 'youtube', 'tiktok', 'x', 'pinterest'];
const lines = (v: string) => v.split('\n').map((s) => s.trim()).filter(Boolean);

export default function BrandPage() {
  const { orgId, companyId, company, can, reloadCompanies } = useSession();
  const ws = useApi<{ workspace: any; brand: Brand | null }>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}` : null);
  const [b, setB] = useState<Brand | null>(null);
  const [text, setText] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<'logo' | 'logoLight' | 'icon' | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!ws.data) { setB(null); return; }
    const x = { ...EMPTY, ...ws.data.brand };
    setB(x); setText(Object.fromEntries(LISTS.map(([k]) => [k, (x[k] ?? []).join('\n')]))); setDirty(false);
  }, [ws.data]);
  const edit = can('brand.update');
  const set = (p: Partial<Brand>) => { setB((x) => ({ ...x!, ...p })); setDirty(true); };

  const sample = useMemo(() => {
    if (!b || !company) return null;
    const colors = b.colors.filter((c) => /^#[0-9a-fA-F]{6}$/.test(c.hex));
    const input = { name: company.name, website: company.website, handle: b.contact.handle, colors, fonts: b.fonts, logoId: b.logoAssetId, logoLightId: b.logoLightAssetId };
    const t = TEMPLATES.filter((x) => x.style === b.designStyle);
    const content = { title: company.name, slides: [{ kind: 'cover' as const, title: b.tagline || company.name, body: b.services[0] ?? company.industry ?? '' }, { kind: 'list' as const, title: 'What we do', items: (b.services.length ? b.services : ['First service', 'Second service', 'Third service']).slice(0, 4) }] };
    const th = themeFromBrand(input);
    return { docs: [buildCarousel(content, t[0].id, input, { w: 1080, h: 1350 }), buildCarousel(content, t[4].id, input, { w: 1080, h: 1350 })], weak: contrast(th.colors.primary, th.colors.onPrimary) < 4.5, media: { ...(b.logoAssetId && b.logoUrl ? { [b.logoAssetId]: b.logoUrl } : {}), ...(b.logoLightAssetId && b.logoLightUrl ? { [b.logoLightAssetId]: b.logoLightUrl } : {}) } };
  }, [b, company]);

  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  if (ws.error) return <Alert tone="red" title="The brand kit could not be loaded">{ws.error}</Alert>;
  if (!b) return <div className="space-y-5"><Skeleton className="h-14 w-72" /><Skeleton className="h-96" /></div>;

  const save = async () => {
    const bad = b.colors.find((c) => !/^#[0-9a-fA-F]{6}$/.test(c.hex));
    if (bad) return toast(`${bad.name || 'A colour'} needs a code like #2449ee`, 'error');
    setBusy(true);
    try {
      const { logoUrl, logoLightUrl, iconUrl, ...rest } = b as any;
      const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v?.trim()));
      await api(`/orgs/${orgId}/workspaces/${companyId}/brand`, {
        method: 'PUT',
        body: {
          tagline: rest.tagline || null, description: rest.description || null, voice: rest.voice || null, audience: rest.audience || null, colors: rest.colors, fonts: rest.fonts.filter(Boolean), languages: rest.languages, styleNotes: rest.styleNotes || null, designStyle: rest.designStyle,
          contact: clean(rest.contact), socialLinks: clean(rest.socialLinks), logoAssetId: rest.logoAssetId, logoLightAssetId: rest.logoLightAssetId, iconAssetId: rest.iconAssetId, ...Object.fromEntries(LISTS.map(([k]) => [k, lines(text[k] ?? '')])),
        },
      });
      toast('Brand kit saved. New posts and carousels use it now.');
      await Promise.all([ws.reload(), reloadCompanies()]);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const Logo = ({ slot, label, url, dark }: { slot: 'logo' | 'logoLight' | 'icon'; label: string; url: string | null; dark?: boolean }) => (
    <button type="button" disabled={!edit} onClick={() => setPick(slot)} className="group text-left">
      <span className={`flex h-28 items-center justify-center rounded-lg border border-zinc-200 p-4 transition group-hover:border-brand-500 dark:border-ink-700 ${dark ? 'bg-ink-900' : 'bg-white'}`}>{url ? <img src={url} alt={label} className="max-h-full max-w-full object-contain" /> : <ImagePlus className="h-6 w-6 text-zinc-400" />}</span>{/* eslint-disable-line @next/next/no-img-element */}
      <span className="mt-1.5 block text-[13px] text-zinc-600 dark:text-zinc-400">{label}</span>
    </button>
  );
  return (
    <div>
      <PageHeader title={<span className="flex items-center gap-3"><CompanyMark company={company} size="md" />{company.name} brand kit</span>} description="Every studio and the AI use these colours, fonts, logos and words."
        actions={edit && <>{dirty && <span className="text-sm text-amber-800 dark:text-amber-200">Not saved yet</span>}<Button loading={busy} disabled={!dirty} onClick={save}>Save brand kit</Button></>} />
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Card><CardHeader title="Logos" /><div className="grid gap-4 px-5 pb-5 sm:grid-cols-3"><Logo slot="logo" label="For light backgrounds" url={b.logoUrl} /><Logo slot="logoLight" label="For dark backgrounds" url={b.logoLightUrl} dark /><Logo slot="icon" label="Icon" url={b.iconUrl} /></div></Card>
          <Card>
            <CardHeader title="Colours" description="Primary, Accent, Dark and Light tint are used by the templates. Add others for your own designs." action={edit && b.colors.length < 12 && <Button size="sm" variant="secondary" onClick={() => set({ colors: [...b.colors, { name: 'Colour', hex: '#888888' }] })}><Plus className="h-4 w-4" /> Add</Button>} />
            <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
              {b.colors.map((c, i) => {
                const put = (p: Partial<Color>) => set({ colors: b.colors.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                return (
                  <div key={i} className="flex items-center gap-2.5">
                    <input type="color" aria-label={`${c.name} colour`} disabled={!edit} value={/^#[0-9a-fA-F]{6}$/.test(c.hex) ? c.hex : '#000000'} onChange={(e) => put({ hex: e.target.value })} className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border border-zinc-200 bg-transparent p-0.5 dark:border-ink-700" />
                    <span className="min-w-0 flex-1"><input aria-label="Colour name" disabled={!edit} value={c.name} onChange={(e) => put({ name: e.target.value })} className="block w-full rounded bg-transparent px-1 text-sm font-medium outline-none focus:ring-2 focus:ring-brand-500/40" /><input aria-label="Colour code" disabled={!edit} value={c.hex} onChange={(e) => put({ hex: e.target.value.trim() })} className="block w-full rounded bg-transparent px-1 text-[13px] text-zinc-500 outline-none focus:ring-2 focus:ring-brand-500/40" /></span>
                    {edit && b.colors.length > 1 && <IconButton label={`Remove ${c.name}`} onClick={() => set({ colors: b.colors.filter((_, j) => j !== i) })}><Trash2 /></IconButton>}
                  </div>
                );
              })}
            </div>
          </Card>
          <Card><CardHeader title="Style" /><div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
            {(['Heading font', 'Text font'] as const).map((l, i) => <Field key={l} label={l}><Select disabled={!edit} value={b.fonts[i] ?? ''} onChange={(e) => { const f = [b.fonts[0] ?? FONTS[0], b.fonts[1] ?? FONTS[3], ...b.fonts.slice(2)]; f[i] = e.target.value; set({ fonts: f }); }}>{!FONTS.includes(b.fonts[i] as any) && <option value={b.fonts[i] ?? ''}>{b.fonts[i] || 'Choose'}</option>}{FONTS.filter((f) => f !== 'Noto Nastaliq Urdu').map((f) => <option key={f}>{f}</option>)}</Select></Field>)}
            <Field label="Template family"><Select disabled={!edit} value={b.designStyle} onChange={(e) => set({ designStyle: e.target.value as Brand['designStyle'] })}><option value="corporate">Corporate and calm</option><option value="authority">Bold and expert</option><option value="news">News and magazine</option></Select></Field>
          </div><p className="px-5 pb-5 text-[13px] text-zinc-500 dark:text-zinc-400">Urdu text always uses Noto Nastaliq Urdu and runs from right to left.</p></Card>
          <Card><CardHeader title="Voice" description="The AI reads this before it writes." /><div className="grid gap-4 px-5 pb-5 md:grid-cols-2">
            <Field label="Tagline" className="md:col-span-2"><Input disabled={!edit} value={b.tagline ?? ''} onChange={(e) => set({ tagline: e.target.value })} /></Field>
            <Field label="What the company does" className="md:col-span-2"><Textarea disabled={!edit} value={b.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>
            <Field label="Voice and tone"><Textarea disabled={!edit} value={b.voice ?? ''} onChange={(e) => set({ voice: e.target.value })} /></Field>
            <Field label="Audience"><Textarea disabled={!edit} value={b.audience ?? ''} onChange={(e) => set({ audience: e.target.value })} /></Field>
            <Field label="Writing notes" className="md:col-span-2"><Textarea disabled={!edit} className="min-h-16" value={b.styleNotes ?? ''} onChange={(e) => set({ styleNotes: e.target.value })} /></Field>
            {LISTS.map(([k, l]) => <Field key={k} label={l} hint="One per line"><Textarea disabled={!edit} value={text[k] ?? ''} onChange={(e) => { setText({ ...text, [k]: e.target.value }); setDirty(true); }} /></Field>)}
            <Field label="Languages" hint="Separated by commas"><Input disabled={!edit} value={b.languages.join(', ')} onChange={(e) => set({ languages: e.target.value.split(',').map((s) => s.trimStart()) })} onBlur={() => set({ languages: b.languages.map((s) => s.trim()).filter(Boolean) })} /></Field>
          </div></Card>
          <Card><CardHeader title="Contact and links" /><div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            {CONTACT.map(([k, l]) => <Field key={k} label={l}><Input disabled={!edit} value={b.contact[k] ?? ''} onChange={(e) => set({ contact: { ...b.contact, [k]: e.target.value } })} /></Field>)}
            {SOCIAL.map((k) => <Field key={k} label={k === 'x' ? 'X' : k === 'linkedin' ? 'LinkedIn' : k === 'youtube' ? 'YouTube' : k === 'tiktok' ? 'TikTok' : k[0].toUpperCase() + k.slice(1)}><Input disabled={!edit} type="url" placeholder="https://" value={b.socialLinks[k] ?? ''} onChange={(e) => set({ socialLinks: { ...b.socialLinks, [k]: e.target.value } })} /></Field>)}
          </div></Card>
        </div>
        <div className="space-y-3 xl:sticky xl:top-24">
          <p className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">How it looks on slides</p>
          {sample && <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">{sample.docs.map((d, i) => <SlideView key={i} doc={d} index={i} media={sample.media} width={i ? 330 : 330} className="w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-ink-700" />)}</div>}
          {sample?.weak && <Badge tone="amber">Text on the primary colour is hard to read. Choose a darker primary.</Badge>}
        </div>
      </div>
      <MediaPicker open={!!pick} onClose={() => setPick(null)} workspaceId={companyId} title="Choose a logo" onPick={(a) => { const k = pick!; set({ [`${k}AssetId`]: a.id, [`${k}Url`]: a.url } as any); setPick(null); }} />
    </div>
  );
}
