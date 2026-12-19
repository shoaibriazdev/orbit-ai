# Technology decisions

Decided 2026-12-19 after the [GitHub review](GITHUB_RESEARCH.md), the [model review](PRETRAINED_MODELS.md) and a check of this PC.

The PC: Intel i5-10210U (4 cores), 15.8 GB RAM with 2–3 GB usually free, Intel graphics only, Node 24, Docker, FFmpeg.

| Area | Chosen | Why | Rejected |
|---|---|---|---|
| Base | Extend the existing project | Login, 2FA, encryption, company isolation, audit log and emergency stop already work and have tests | Starting again |
| API | Fastify 5 + zod (TypeScript) | Already in place, light on RAM | NestJS, Django |
| Web | Next.js 15 + React 19 + Tailwind 4 | Already in place | Moving to Next 16 now: no gain for this release |
| Database | PostgreSQL 17 with row-level security | Organisations stay separate even if a query has a bug | MongoDB, SQLite |
| Jobs | BullMQ on Valkey | Already in place, with retries and delays | Temporal (heavy), Trigger.dev |
| AI calls | Our own small adapter over official HTTP APIs | One place for keys, limits, cost and free mode | LiteLLM proxy, LangChain |
| Free text model | Groq `openai/gpt-oss-120b`, then `gpt-oss-20b` | Free quota, quick, good JSON | Local models: too slow on this CPU |
| Images | Pollinations, OpenAI, Gemini, Cloudflare and Together adapters; Openverse for free stock photos | Choice without lock-in | Keyless Pollinations: answered 503 and 402 in our test, so it is not offered as free |
| Carousel editor | Konva + react-konva | MIT, export built in, works with React | tldraw (paid), Fabric.js (no React layer), Polotno (paid) |
| Export | fflate (ZIP), pdf-lib (PDF), FFmpeg (MP4) | Small and permissive | Remotion (company licence) |
| Image edits | sharp | Fast on CPU | ImageMagick |
| Background removal | u2netp with onnxruntime in the media service | Runs on this CPU, Apache-2.0 | IMG.LY (AGPL), BRIA RMBG (non-commercial) |
| Company memory | Verified facts and reviewer feedback in Postgres now; pgvector later | Same isolation rules | A separate vector database |
| Automation builder (later) | xyflow canvas on BullMQ | MIT | Embedding n8n (licence) |
| Voice (later) | Kokoro for English; Urdu voice still being chosen | Apache-2.0 | edge-tts (unofficial), XTTS and MMS (non-commercial) |
| Video generation (later) | Hosted models or a GPU server | No GPU here | Local video models |

## Rules built into the code

- **Free mode is on by default.** The router uses only providers marked free quota or local. When the quota is used up, the job waits. A paid provider never starts by itself.
- **Publishing is off by default.** Due posts raise a reminder; nothing is sent to a social network.
- **Facts come from the company's knowledge base.** Numbers and promises that are not in a verified fact are flagged for the reviewer.
- **Patient details are blocked** before text leaves for an outside AI provider.
- **Nothing is deleted.** The app's database role has no DELETE right; items are archived.
