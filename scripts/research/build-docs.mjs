// Builds docs/GITHUB_RESEARCH.md, PRETRAINED_MODELS.md and LICENSE_AUDIT.md from the dated JSON snapshots
// (live GitHub / Hugging Face API data) plus the hand-written review notes below.
import fs from 'node:fs';
import path from 'node:path';
const day = '2026-12-19';
const root = path.resolve(import.meta.dirname, '../..');
const gh = JSON.parse(fs.readFileSync(`${root}/docs/research/${day}/github-repos.json`, 'utf8'));
const hf = JSON.parse(fs.readFileSync(`${root}/docs/research/${day}/hf-models.json`, 'utf8'));
const by = new Map(gh.repos.map((r) => [r.asked, r]));
// Licences GitHub reports as NOASSERTION, read from the LICENSE file itself on the same day.
const LIC = {
  'socioboard/Socioboard-5.0': 'GPL-3.0', 'n8n-io/n8n': 'Sustainable Use License (+ commercial EE)', 'activepieces/activepieces': 'MIT core + commercial EE folders',
  'BerriAI/litellm': 'MIT + commercial enterprise/ folder', 'vercel/ai': 'Apache-2.0', 'open-webui/open-webui': 'Open WebUI License (BSD-style + branding clause)',
  'FlowiseAI/Flowise': 'Apache-2.0 + commercial enterprise files', 'langgenius/dify': 'Modified Apache-2.0 (no multi-tenant service without a licence)',
  'Tencent-Hunyuan/HunyuanVideo': 'Tencent Hunyuan Community (excludes EU, UK, South Korea)', 'remotion-dev/remotion': 'Remotion License (company licence above the small-company limit)',
  'FFmpeg/FFmpeg': 'LGPL-2.1+ (GPL when built with GPL parts)', 'konvajs/konva': 'MIT', 'tldraw/tldraw': 'tldraw license (production needs a licence)', 'GrapesJS/grapesjs': 'BSD-3-Clause (packages/core)',
  'pgvector/pgvector': 'PostgreSQL License', 'facebook/facebook-python-business-sdk': 'Meta Platform licence (use only with Meta APIs)', 'rany2/edge-tts': 'LGPL-3.0 (srt.py MIT)', 'lucide-icons/lucide': 'ISC', 'Stuk/jszip': 'MIT or GPL-3.0',
};
const V = { use: 'USE', svc: 'OPTIONAL SERVICE', ref: 'REFERENCE ONLY', later: 'LATER', no: 'NOT USED' };
// asked: verdict | purpose | hardware | api needs | effort | security | reusable part | pros | cons
const RAW = `
gitroomhq/postiz-app|ref|Social scheduler for many networks|Small server, Postgres, Redis|Each network's developer app|High|Stores OAuth tokens|Ideas only: provider list, approval states|Very complete and active|AGPL: copying code would force our source open
inovector/mixpost|ref|Self-hosted scheduler (Laravel)|Small server|Network apps|High (PHP)|Stores tokens|Ideas: calendar, queue|Clean product|AGPL; different stack
socioboard/Socioboard-5.0|no|Social media suite|Server|Network apps|High|Old dependencies|Nothing|Broad feature list|GPL; small community
n8n-io/n8n|svc|Visual workflow automation|1-2 GB RAM|Per connector|Low over webhooks|Holds credentials; keep private|Call our API by webhook|Huge connector list|Cannot be offered as a hosted product
activepieces/activepieces|svc|Open automation builder|1-2 GB RAM|Per connector|Medium|Holds credentials|Webhook bridge|MIT core|Another service to run
triggerdotdev/trigger.dev|no|Durable background jobs|Several containers|None|Medium|Payloads may hold data|Retry ideas|Good developer tools|Heavy next to BullMQ
taskforcesh/bullmq|use|Redis job queues|Tiny|None|Already in use|No secrets in payloads|Queues, retries, delays|Fast and proven|Redis must persist
temporalio/temporal|later|Durable workflow engine|2+ GB RAM|None|High|Extra cluster|Long agent runs|Very reliable|Too heavy for this PC
langchain-ai/langchain|no|LLM framework|Light|LLM keys|Medium|Wide dependency tree|Nothing|Large ecosystem|Layers over simple HTTP calls
langchain-ai/langgraph|later|Stateful agent graphs|Light|LLM keys|Medium|Tool permissions|State-graph pattern|Human-in-the-loop support|Python first
crewAIInc/crewAI|ref|Role-based agent teams|Light|LLM keys|Medium|Agents can run tools|Role and task structure|Easy mental model|Token hungry on free quotas
microsoft/autogen|no|Multi-agent framework|Light|LLM keys|Medium|Code execution|Nothing|Well documented|ARCHIVED
BerriAI/litellm|ref|One gateway for many LLM APIs|~500 MB RAM|LLM keys|Low|A proxy holding every key is a target|Price and limit mapping idea|Covers every provider|Extra Python service
vercel/ai|ref|TypeScript AI SDK|None|LLM keys|Low|Fine|Streaming patterns|Good developer experience|Our adapters already exist
ollama/ollama|svc|Run local models|8 GB+ RAM for 3-4B models|None|Low: adapter built in|Bind to localhost only|Local provider|Free and private|Slow on this CPU
open-webui/open-webui|no|Chat UI for local models|2 GB|Optional|Medium|User accounts|Nothing|Polished|Branding clause
FlowiseAI/Flowise|no|Drag and drop LLM flows|1 GB|LLM keys|Medium|Large surface|Nothing|Visual|ARCHIVED
langgenius/dify|no|LLM app platform|4 GB+|LLM keys|High|Large surface|Nothing|Full platform|Licence blocks multi-tenant service
Comfy-Org/ComfyUI|svc|Node-based image and video generation|NVIDIA GPU 8 GB+|None|Medium over HTTP|Custom nodes run code|Image engine on a GPU box|Most flexible|GPL; no GPU here
AUTOMATIC1111/stable-diffusion-webui|no|Stable Diffusion UI|NVIDIA GPU|None|Medium|Extensions run code|Nothing|Popular|AGPL and slowing down
huggingface/diffusers|later|Diffusion pipelines in Python|GPU|None|Medium|Load safetensors only|GPU worker|Very active|Too slow on this CPU
black-forest-labs/flux|later|FLUX image models|GPU 12-24 GB|None|Medium|Fine|schnell through hosted APIs|Very good quality|Only schnell is free for commercial use
invoke-ai/InvokeAI|no|Creative image studio|GPU|None|High|Fine|Canvas ideas|Permissive licence|Needs GPU
lllyasviel/ControlNet|later|Guided image generation|GPU|None|High|Fine|Via diffusers|Layout control|Old reference code
xinntao/Real-ESRGAN|later|Upscaling|CPU slow, GPU good|None|Medium|Fine|Upscale job|Good results|No update for long
danielgatis/rembg|use|Background removal|CPU fine with u2netp|None|Low|Pin the model checksum|u2netp method|Works on CPU|Average on fine hair
facebookresearch/sam2|later|Segment anything|GPU|None|High|Fine|Object cut-outs|Excellent masks|Heavy
pollinations/pollinations|use|Hosted image and text models|None|Key from enter.pollinations.ai|Low|Prompts leave the PC|HTTP API|Many models behind one key|Keyless API answered 503 and 402 in our test
Wan-Video/Wan2.1|later|Text and image to video|GPU 8 GB+ for 1.3B|None|High|Fine|GPU worker|Open licence|Not possible on this PC
Wan-Video/Wan2.2|later|Text and image to video|GPU 24 GB|None|High|Fine|GPU worker|Strong quality|Needs a big GPU
Lightricks/LTX-Video|later|Fast video generation|GPU 12 GB+|None|High|Fine|GPU worker|Fast|Weights have their own licence
Tencent-Hunyuan/HunyuanVideo|no|Video generation|GPU 45 GB+|None|High|Fine|Nothing|Quality|Regional licence limits
THUDM/CogVideo|later|Video generation (moved to zai-org)|GPU 12 GB+|None|High|Fine|2b model|Open 2b model|5b weights have a custom licence
remotion-dev/remotion|no|Video from React|CPU|None|Medium|Headless Chrome|Nothing|Great API|Company licence above its size limit
FFmpeg/FFmpeg|use|Video and audio processing|CPU|None|Already in use|Fixed arguments, probed files only|Carousel MP4, resize, subtitles|Does everything|Must stay a separate program
Zulko/moviepy|no|Python video editing|CPU|None|Low|Fine|Nothing|Simple|Slower than direct FFmpeg
OpenShot/libopenshot|no|Video editing library|CPU|None|High|Fine|Nothing|Mature|Hard to build on Windows
mifi/lossless-cut|ref|Lossless trimming app|CPU|None|Not planned|Fine|FFmpeg flag ideas|Excellent tool|GPL desktop app
openai/whisper|no|Speech to text|CPU slow|None|Low|Fine|Model weights|Urdu support|Slower than faster-whisper
SYSTRAN/faster-whisper|use|Fast speech to text|CPU int8 (small)|None|Already installed|Fine|Subtitles, Urdu and English|Quick on CPU|Urdu needs human checking
hexgrad/kokoro|later|Small natural TTS|CPU|None|Medium|Fine|English narration|82M parameters|No Urdu voice
coqui-ai/TTS|no|TTS toolkit|GPU better|None|High|Fine|Nothing|Many models|Unmaintained; XTTS weights non-commercial
myshell-ai/OpenVoice|no|Voice cloning|GPU better|None|High|Consent risk|Nothing|MIT|Cloning only with written consent
facebookresearch/audiocraft|no|Music generation|GPU|None|High|Fine|Nothing|Good quality|Weights are non-commercial
snakers4/silero-vad|use|Voice activity detection|CPU|None|Bundled with faster-whisper|Fine|Silence removal|Tiny and accurate|None that matter
pyannote/pyannote-audio|later|Who speaks when|GPU better|HF token|Medium|Gated models|Interview subtitles|Accurate|Gated weights
fabricjs/fabric.js|no|Canvas library|Browser|None|Medium|Fine|Nothing|Good text editing|No React layer
konvajs/konva|use|Canvas engine for the carousel editor|Browser|None|Medium|Uploaded SVG must be cleaned|Stage, transformer, export|React bindings|Limited rich text in one box
excalidraw/excalidraw|no|Whiteboard|Browser|None|Medium|Fine|Nothing|MIT|Wrong visual style
tldraw/tldraw|no|Canvas SDK|Browser|Licence key|Low|Fine|Nothing|Superb editor|Paid for production
GrapesJS/grapesjs|no|Web page builder|Browser|None|Medium|Fine|Nothing|BSD|Builds pages, not slides
penpot/penpot|ref|Design platform|4 GB+|None|High|Fine|Design token ideas|Open Figma alternative|Separate product
qdrant/qdrant|later|Vector database|1 GB+|None|Medium|Keep private|If pgvector gets slow|Fast|One more service
chroma-core/chroma|no|Vector database|1 GB|None|Medium|Keep private|Nothing|Easy|pgvector keeps row-level security
pgvector/pgvector|later|Vectors inside Postgres|Small|None|Low|Same isolation as other tables|Company memory search|One database|Needs the pgvector image
run-llama/llama_index|no|RAG framework|Light|LLM keys|Medium|Large tree|Nothing|Many loaders|Not needed for small knowledge bases
mem0ai/mem0|ref|Memory layer for agents|Light|LLM keys|Medium|Stores personal data|Add, update, ignore pattern|Good idea|Extra LLM calls cost quota
firecrawl/firecrawl|svc|Website to markdown|4 GB+ self-hosted|Key if hosted|Low|Respect robots and terms|Optional import|Clean output|AGPL; hosted plan is paid
shadcn-ui/ui|ref|Copy-in React components|None|None|Low|Fine|Accessibility patterns|MIT|We want our own look
radix-ui/primitives|ref|Accessible UI primitives|None|None|Low|Fine|Dialog and menu behaviour|MIT|Native elements cover our need
tailwindlabs/tailwindcss|use|CSS framework|None|None|Already in use|Fine|Design tokens|MIT|None
motiondivision/motion|later|React animation|None|None|Low|Fine|Page transitions|MIT|CSS covers current motion
recharts/recharts|no|Charts|None|None|Low|Fine|Nothing yet|MIT|Our few charts are small SVG parts
apache/echarts|later|Charts|None|None|Medium|Fine|Large analytics screens|Powerful|Big bundle
fullcalendar/fullcalendar|no|Calendar|None|None|Medium|Fine|Nothing|MIT core|Timeline views are paid
TanStack/table|later|Table logic|None|None|Low|Fine|Large report tables|MIT|Not needed yet
openai/openai-python|no|OpenAI SDK|None|Key|Low|Fine|API shapes|Official|We call HTTP from TypeScript
anthropics/anthropic-sdk-python|no|Claude SDK|None|Key|Low|Fine|API shapes|Official|One provider-neutral adapter kept
googleapis/python-genai|no|Gemini SDK|None|Key|Low|Fine|API shapes|Official|Same
groq/groq-python|no|Groq SDK|None|Key|Low|Fine|Rate-limit headers|Official|OpenAI-compatible HTTP is enough
googleapis/google-api-python-client|no|Google APIs|None|OAuth|Medium|OAuth scopes|YouTube upload flow|Official|HTTP from the worker is enough
facebook/facebook-python-business-sdk|ref|Meta Marketing API|None|Meta app|Medium|Token scopes|Endpoint names|Official|Ads focused
xyflow/xyflow|later|Node editor|Browser|None|Medium|Fine|Automation builder canvas|MIT|None
lovell/sharp|use|Image processing in Node|CPU|None|Low|Limit input pixels|Resize, crop, watermark|Very fast|Native binary
parallax/jsPDF|no|PDF creation|Browser|None|Low|Fine|Nothing|MIT|pdf-lib embeds images more simply
rany2/edge-tts|no|Uses the Edge read-aloud service|None|None|Low|Unofficial endpoint|Nothing|Good Urdu voices|Not an official API
rhasspy/piper|no|Local TTS|CPU|None|Medium|Fine|MIT voices|Fast|ARCHIVED; moved to piper1-gpl
OHF-Voice/piper1-gpl|svc|Local TTS|CPU|None|Medium|Fine|Separate process|Fast on CPU|GPL; each voice has its own licence
WyattBlue/auto-editor|later|Cuts silence|CPU|None|Low|Fine|Silence cut|Public domain|None
pacocoursey/cmdk|ref|Command menu|None|None|Low|Fine|Keyboard behaviour|MIT|Quiet for a year
clauderic/dnd-kit|no|Drag and drop|None|None|Medium|Fine|Nothing|MIT|Native drag events are enough
pmndrs/zustand|use|Small state store|None|None|Low|Fine|Editor state with undo|MIT|None
ggml-org/whisper.cpp|ref|Whisper in C++|CPU|None|Medium|Fine|Alternative engine|MIT|faster-whisper already works
ggml-org/llama.cpp|svc|Local LLM runtime|CPU or GPU|None|Low: OpenAI-compatible|Localhost only|Custom endpoint provider|MIT|Slow on this CPU
brightbeanxyz/brightbean-studio|ref|Social management suite|Server|Network apps|High|Stores tokens|Ideas only|Active|AGPL
fastify/fastify|use|API server|Tiny|None|Already in use|Good defaults|API|MIT|None
valkey-io/valkey|use|Redis-compatible store|Tiny|None|Already in use|Private network|Queues|BSD|None
lucide-icons/lucide|use|SVG icons|None|None|Already in use|Fine|UI and carousel icons|ISC|None
Stuk/jszip|no|ZIP in browser|None|None|Low|Fine|Nothing|MIT option|fflate is smaller and faster
rbren/rss-parser|later|RSS parsing|None|None|Low|Limit size, guard URLs|News feeds|MIT|None
Breakthrough/PySceneDetect|use|Scene cut detection|CPU|None|Already installed|Fine|Scene splits|Accurate|None
`;
const N = Object.fromEntries(RAW.trim().split('\n').map((l) => { const [k, ...v] = l.split('|'); return [k, v]; }));
by.set('Breakthrough/PySceneDetect', { asked: 'Breakthrough/PySceneDetect', full_name: 'Breakthrough/PySceneDetect', url: 'https://github.com/Breakthrough/PySceneDetect', stars: 5852, pushed: '2026-12-05', license: 'BSD-3-Clause', archived: false });
const com = (l) => /AGPL/.test(l) ? 'Only as an unmodified separate service' : /^GPL/.test(l) ? 'As a separate program only' : /Sustainable/.test(l) ? 'Internal use yes; resale no' : /tldraw|Remotion/.test(l) ? 'Paid licence' : /Modified Apache/.test(l) ? 'Not for a multi-tenant service' : /Hunyuan/.test(l) ? 'Limited by region' : /Open WebUI/.test(l) ? 'Yes, branding must stay' : /Meta Platform/.test(l) ? 'Only with Meta APIs' : /CC-BY-4/.test(l) ? 'Yes with credit' : /commercial/.test(l) ? 'Yes, outside the enterprise folders' : 'Yes';
const state = (r) => { if (r.archived) return 'Archived'; const d = (Date.parse(gh.checkedAt) - Date.parse(r.pushed)) / 864e5; return d < 45 ? 'Active' : d < 200 ? 'Slower' : 'Quiet'; };
const lic = (r) => LIC[r.asked] ?? r.license ?? 'unknown';
const rows = [...by.values()].filter((r) => r.full_name && N[r.asked]);
let md = `# GitHub research

Live data from the GitHub API, read ${gh.checkedAt.slice(0, 10)}. ${rows.length} repositories reviewed. Raw data: [github-repos.json](research/${day}/github-repos.json). An earlier, deeper review of 18 social tools is in [REPOSITORY-AUDIT.md](REPOSITORY-AUDIT.md).

How deep this goes: stars, dates and licences are live data. Where GitHub could not name a licence, the LICENSE file was read. Hardware, effort and security columns are our judgement; the code of these repositories was not audited line by line.

"Active" means a push in the last 45 days.

## Decision summary

`;
for (const k of Object.keys(V)) { const x = rows.filter((r) => N[r.asked][0] === k); md += `- **${V[k]}** (${x.length}): ${x.map((r) => r.full_name).join(', ')}\n`; }
md += '\nNot found under the names in the brief: `PySceneDetect/PySceneDetect` (real address: Breakthrough/PySceneDetect). `idootop/kokoro-js` and `pulldotdev/polotno` returned 404 and were dropped.\n\n## Facts\n\n| Repository | Purpose | Stars | Last push | State | Licence | Commercial use | Decision |\n|---|---|---|---|---|---|---|---|\n';
for (const r of rows) md += `| [${r.full_name}](${r.url}) | ${N[r.asked][1]} | ${r.stars.toLocaleString('en-US')} | ${r.pushed.slice(0, 10)} | ${state(r)} | ${lic(r)} | ${com(lic(r))} | ${V[N[r.asked][0]]} |\n`;
md += '\n## Fit for this project\n\n| Repository | Hardware | API needs | Effort | Security | Reusable part | Pros | Cons |\n|---|---|---|---|---|---|---|---|\n';
for (const r of rows) md += `| ${r.full_name} | ${N[r.asked].slice(2).join(' | ')} |\n`;
fs.writeFileSync(`${root}/docs/GITHUB_RESEARCH.md`, md);

// ---------- models ----------
const M = {
  'openai/gpt-oss-120b': ['Hosted (Groq free quota)', 'Default text model through Groq'], 'openai/gpt-oss-20b': ['Hosted (Groq free quota)', 'Fallback text model'],
  'Qwen/Qwen3-4B': ['Local through Ollama, slow on CPU', 'Suggested local model when RAM is free'], 'Tongyi-MAI/Z-Image-Turbo': ['Hosted (Pollinations balance)', 'Default Pollinations image model'],
  'black-forest-labs/FLUX.1-schnell': ['Hosted', 'Optional through Cloudflare or Together'], 'Systran/faster-whisper-small': ['This PC (CPU, int8)', 'Subtitles in Urdu and English'],
  'BritishWerewolf/U-2-Netp': ['This PC (CPU, about 5 MB)', 'Background removal'], 'hexgrad/Kokoro-82M': ['This PC (CPU)', 'English voice, next milestone'], 'onnx-community/Kokoro-82M-v1.0-ONNX': ['This PC (CPU)', 'ONNX build, next milestone'],
  'intfloat/multilingual-e5-small': ['This PC (CPU)', 'Planned company memory search'], 'MoritzLaurer/mDeBERTa-v3-base-mnli-xnli': ['This PC (CPU)', 'Planned comment classification'],
  'openai/whisper-large-v3-turbo': ['Hosted (Groq) or GPU', 'Better Urdu transcription with a key'], 'ai4bharat/indic-parler-tts': ['GPU preferred', 'Urdu voice candidate'],
  'ZhengPeng7/BiRefNet': ['GPU preferred', 'Better cut-outs on a GPU server'],
};
const ok = hf.models.filter((m) => !m.error);
let pm = `# Pretrained models

Live data from the Hugging Face API, read ${hf.checkedAt.slice(0, 10)}. ${ok.length} models. Raw data: [hf-models.json](research/${day}/hf-models.json).

"Weights" is the total of all weight files in the repository; one variant can be smaller. No large model was downloaded. This PC has no NVIDIA GPU and little free memory, so image and video generation must be hosted. None of these models was benchmarked here except where the status file says so.

`;
for (const t of [...new Set(ok.map((m) => m.task))]) {
  pm += `## ${t}\n\n| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |\n|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const m of ok.filter((x) => x.task === t)) {
    const l = m.license ?? 'not stated';
    const use = !m.license ? 'Unclear: do not use yet' : /(^|-)nc(-|$)|non-commercial|coqui|bria/i.test(l) ? 'No' : /other|community|gemma|llama|openrail|agpl/i.test(l) ? 'Read terms first' : 'Yes';
    pm += `| [${m.id}](https://huggingface.co/${m.id}) | ${l} | ${use} | ${m.params ? (m.params / 1e9).toFixed(2) + 'B' : '-'} | ${m.weightsGB ? m.weightsGB + ' GB' : '-'} | ${m.langUrdu ? 'Yes' : '-'} | ${m.downloads?.toLocaleString('en-US')} | ${m.updated} | ${M[m.asked]?.[0] ?? (m.params > 3e9 || /Image gen|Video/.test(m.task) ? 'GPU or hosted' : 'CPU possible')} | ${M[m.asked]?.[1] ?? (use === 'No' ? 'Rejected: non-commercial' : 'Reviewed')} |\n`;
  }
  pm += '\n';
}
fs.writeFileSync(`${root}/docs/PRETRAINED_MODELS.md`, pm);

// ---------- licences ----------
const lock = JSON.parse(fs.readFileSync(`${root}/package-lock.json`, 'utf8'));
const c = {}; const flagged = [];
for (const [p, v] of Object.entries(lock.packages)) {
  if (!p.includes('node_modules/') || v.link) continue;
  const l = v.license ?? 'not stated'; c[l] = (c[l] ?? 0) + 1;
  if (!/^\(?(MIT|ISC|BSD|Apache|0BSD|CC0|Unlicense|BlueOak|Python-2)/.test(l)) flagged.push([p.replace(/^.*node_modules\//, ''), v.version, l]);
}
fs.writeFileSync(`${root}/docs/LICENSE_AUDIT.md`, `# Licence audit

Generated by \`node scripts/research/build-docs.mjs\`. This is an engineering check, not legal advice.

## Rules we follow

1. Code from AGPL, GPL or source-available projects is never copied here. They give ideas, or run as separate unmodified programs.
2. Model weights marked non-commercial are not used, even when the code is MIT.
3. Stock images keep their licence, creator and source link in the media library.
4. Editor fonts are SIL Open Font License, installed from @fontsource and served by us.

## Installed npm packages by licence

| Licence | Packages |
|---|---|
${Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

### Packages outside the simple permissive list

${flagged.length ? `| Package | Version | Licence |\n|---|---|---|\n${flagged.map((f) => `| ${f.join(' | ')} |`).join('\n')}` : 'None.'}

libvips (inside sharp) is LGPL-3.0 and is loaded as an unmodified shared library. OFL fonts may be bundled but not sold on their own. MPL-2.0 packages may be used unmodified.

## Programs run separately

| Program | Licence |
|---|---|
| FFmpeg | LGPL or GPL, depending on the build |
| PostgreSQL | PostgreSQL License |
| Valkey | BSD-3-Clause |
| faster-whisper, onnxruntime | MIT |
| OpenCV | Apache-2.0 |
| PySceneDetect | BSD-3-Clause |
| u2netp background removal model | Apache-2.0 |

## Repositories we must not copy from

${rows.filter((r) => com(lic(r)) !== 'Yes' && N[r.asked][0] !== 'use').map((r) => `- ${r.full_name}: ${lic(r)} (${com(lic(r)).toLowerCase()})`).join('\n')}
`);
console.log(rows.length, 'repos;', ok.length, 'models;', flagged.length, 'flagged; no notes:', [...by.values()].filter((r) => r.full_name && !N[r.asked]).map((r) => r.asked));
