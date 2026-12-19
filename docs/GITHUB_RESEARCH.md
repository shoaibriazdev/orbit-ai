# GitHub research

Live data from the GitHub API, read 2026-12-19. 91 repositories reviewed. Raw data: [github-repos.json](research/2026-12-19/github-repos.json). An earlier, deeper review of 18 social tools is in [REPOSITORY-AUDIT.md](REPOSITORY-AUDIT.md).

How deep this goes: stars, dates and licences are live data. Where GitHub could not name a licence, the LICENSE file was read. Hardware, effort and security columns are our judgement; the code of these repositories was not audited line by line.

"Active" means a push in the last 45 days.

## Decision summary

- **USE** (14): taskforcesh/bullmq, danielgatis/rembg, pollinations/pollinations, FFmpeg/FFmpeg, SYSTRAN/faster-whisper, snakers4/silero-vad, konvajs/konva, tailwindlabs/tailwindcss, lovell/sharp, pmndrs/zustand, fastify/fastify, valkey-io/valkey, lucide-icons/lucide, Breakthrough/PySceneDetect
- **OPTIONAL SERVICE** (7): n8n-io/n8n, activepieces/activepieces, ollama/ollama, Comfy-Org/ComfyUI, firecrawl/firecrawl, OHF-Voice/piper1-gpl, ggml-org/llama.cpp
- **REFERENCE ONLY** (14): gitroomhq/postiz-app, inovector/mixpost, crewAIInc/crewAI, BerriAI/litellm, vercel/ai, mifi/lossless-cut, penpot/penpot, mem0ai/mem0, shadcn-ui/ui, radix-ui/primitives, meta/facebook-python-business-sdk, dip/cmdk, ggml-org/whisper.cpp, brightbeanxyz/brightbean-studio
- **LATER** (21): temporalio/temporal, langchain-ai/langgraph, huggingface/diffusers, black-forest-labs/flux, lllyasviel/ControlNet, xinntao/Real-ESRGAN, facebookresearch/sam2, Wan-Video/Wan2.1, Wan-Video/Wan2.2, Lightricks/LTX-Video, zai-org/CogVideo, hexgrad/kokoro, pyannote/pyannote-audio, qdrant/qdrant, pgvector/pgvector, motiondivision/motion, apache/echarts, TanStack/table, xyflow/xyflow, WyattBlue/auto-editor, rbren/rss-parser
- **NOT USED** (35): Socioboard-developers/Socioboard-5.0, triggerdotdev/trigger.dev, langchain-ai/langchain, microsoft/autogen, open-webui/open-webui, FlowiseAI/Flowise, langgenius/dify, AUTOMATIC1111/stable-diffusion-webui, invoke-ai/InvokeAI, Tencent-Hunyuan/HunyuanVideo, remotion-dev/remotion, Zulko/moviepy, OpenShot/libopenshot, openai/whisper, coqui-ai/TTS, myshell-ai/OpenVoice, facebookresearch/audiocraft, fabricjs/fabric.js, excalidraw/excalidraw, tldraw/tldraw, GrapesJS/grapesjs, chroma-core/chroma, run-llama/llama_index, recharts/recharts, fullcalendar/fullcalendar, openai/openai-python, anthropics/anthropic-sdk-python, googleapis/python-genai, groq/groq-python, googleapis/google-api-python-client, parallax/jsPDF, rany2/edge-tts, rhasspy/piper, clauderic/dnd-kit, Stuk/jszip

Not found under the names in the brief: `PySceneDetect/PySceneDetect` (real address: Breakthrough/PySceneDetect). `idootop/kokoro-js` and `pulldotdev/polotno` returned 404 and were dropped.

## Facts

| Repository | Purpose | Stars | Last push | State | Licence | Commercial use | Decision |
|---|---|---|---|---|---|---|---|
| [gitroomhq/postiz-app](https://github.com/gitroomhq/postiz-app) | Social scheduler for many networks | 44,137 | 2026-12-18 | Active | AGPL-3.0 | Only as an unmodified separate service | REFERENCE ONLY |
| [inovector/mixpost](https://github.com/inovector/mixpost) | Self-hosted scheduler (Laravel) | 4,040 | 2026-12-18 | Active | AGPL-3.0 | Only as an unmodified separate service | REFERENCE ONLY |
| [Socioboard-developers/Socioboard-5.0](https://github.com/Socioboard-developers/Socioboard-5.0) | Social media suite | 1,532 | 2026-11-11 | Active | GPL-3.0 | As a separate program only | NOT USED |
| [n8n-io/n8n](https://github.com/n8n-io/n8n) | Visual workflow automation | 214,643 | 2026-12-19 | Active | Sustainable Use License (+ commercial EE) | Internal use yes; resale no | OPTIONAL SERVICE |
| [activepieces/activepieces](https://github.com/activepieces/activepieces) | Open automation builder | 26,185 | 2026-12-19 | Active | MIT core + commercial EE folders | Yes, outside the enterprise folders | OPTIONAL SERVICE |
| [triggerdotdev/trigger.dev](https://github.com/triggerdotdev/trigger.dev) | Durable background jobs | 16,983 | 2026-12-18 | Active | Apache-2.0 | Yes | NOT USED |
| [taskforcesh/bullmq](https://github.com/taskforcesh/bullmq) | Redis job queues | 9,685 | 2026-12-19 | Active | MIT | Yes | USE |
| [temporalio/temporal](https://github.com/temporalio/temporal) | Durable workflow engine | 25,161 | 2026-12-19 | Active | MIT | Yes | LATER |
| [langchain-ai/langchain](https://github.com/langchain-ai/langchain) | LLM framework | 150,939 | 2026-12-19 | Active | MIT | Yes | NOT USED |
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | Stateful agent graphs | 46,505 | 2026-12-18 | Active | MIT | Yes | LATER |
| [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) | Role-based agent teams | 62,038 | 2026-12-19 | Active | MIT | Yes | REFERENCE ONLY |
| [microsoft/autogen](https://github.com/microsoft/autogen) | Multi-agent framework | 62,006 | 2026-11-12 | Archived | CC-BY-4.0 | Yes with credit | NOT USED |
| [BerriAI/litellm](https://github.com/BerriAI/litellm) | One gateway for many LLM APIs | 65,314 | 2026-12-19 | Active | MIT + commercial enterprise/ folder | Yes, outside the enterprise folders | REFERENCE ONLY |
| [vercel/ai](https://github.com/vercel/ai) | TypeScript AI SDK | 28,643 | 2026-12-18 | Active | Apache-2.0 | Yes | REFERENCE ONLY |
| [ollama/ollama](https://github.com/ollama/ollama) | Run local models | 190,696 | 2026-12-19 | Active | MIT | Yes | OPTIONAL SERVICE |
| [open-webui/open-webui](https://github.com/open-webui/open-webui) | Chat UI for local models | 161,481 | 2026-12-19 | Active | Open WebUI License (BSD-style + branding clause) | Yes, branding must stay | NOT USED |
| [FlowiseAI/Flowise](https://github.com/FlowiseAI/Flowise) | Drag and drop LLM flows | 55,623 | 2026-08-13 | Archived | Apache-2.0 + commercial enterprise files | Yes, outside the enterprise folders | NOT USED |
| [langgenius/dify](https://github.com/langgenius/dify) | LLM app platform | 163,332 | 2026-12-19 | Active | Modified Apache-2.0 (no multi-tenant service without a licence) | Not for a multi-tenant service | NOT USED |
| [Comfy-Org/ComfyUI](https://github.com/Comfy-Org/ComfyUI) | Node-based image and video generation | 152,001 | 2026-12-19 | Active | GPL-3.0 | As a separate program only | OPTIONAL SERVICE |
| [AUTOMATIC1111/stable-diffusion-webui](https://github.com/AUTOMATIC1111/stable-diffusion-webui) | Stable Diffusion UI | 165,426 | 2026-03-02 | Quiet | AGPL-3.0 | Only as an unmodified separate service | NOT USED |
| [huggingface/diffusers](https://github.com/huggingface/diffusers) | Diffusion pipelines in Python | 35,135 | 2026-12-19 | Active | Apache-2.0 | Yes | LATER |
| [black-forest-labs/flux](https://github.com/black-forest-labs/flux) | FLUX image models | 26,113 | 2025-07-31 | Quiet | Apache-2.0 | Yes | LATER |
| [invoke-ai/InvokeAI](https://github.com/invoke-ai/InvokeAI) | Creative image studio | 29,385 | 2026-12-19 | Active | Apache-2.0 | Yes | NOT USED |
| [lllyasviel/ControlNet](https://github.com/lllyasviel/ControlNet) | Guided image generation | 34,183 | 2024-02-25 | Quiet | Apache-2.0 | Yes | LATER |
| [xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) | Upscaling | 38,250 | 2024-08-06 | Quiet | BSD-3-Clause | Yes | LATER |
| [danielgatis/rembg](https://github.com/danielgatis/rembg) | Background removal | 26,275 | 2026-12-18 | Active | MIT | Yes | USE |
| [facebookresearch/sam2](https://github.com/facebookresearch/sam2) | Segment anything | 20,380 | 2026-05-30 | Quiet | Apache-2.0 | Yes | LATER |
| [pollinations/pollinations](https://github.com/pollinations/pollinations) | Hosted image and text models | 5,384 | 2026-12-19 | Active | MIT | Yes | USE |
| [Wan-Video/Wan2.1](https://github.com/Wan-Video/Wan2.1) | Text and image to video | 17,749 | 2026-03-05 | Quiet | Apache-2.0 | Yes | LATER |
| [Wan-Video/Wan2.2](https://github.com/Wan-Video/Wan2.2) | Text and image to video | 20,287 | 2026-09-21 | Slower | Apache-2.0 | Yes | LATER |
| [Lightricks/LTX-Video](https://github.com/Lightricks/LTX-Video) | Fast video generation | 11,769 | 2026-11-02 | Slower | Apache-2.0 | Yes | LATER |
| [Tencent-Hunyuan/HunyuanVideo](https://github.com/Tencent-Hunyuan/HunyuanVideo) | Video generation | 12,939 | 2026-10-08 | Slower | Tencent Hunyuan Community (excludes EU, UK, South Korea) | Limited by region | NOT USED |
| [zai-org/CogVideo](https://github.com/zai-org/CogVideo) | Video generation (moved to zai-org) | 13,406 | 2025-11-04 | Quiet | Apache-2.0 | Yes | LATER |
| [remotion-dev/remotion](https://github.com/remotion-dev/remotion) | Video from React | 80,313 | 2026-12-19 | Active | Remotion License (company licence above the small-company limit) | Paid licence | NOT USED |
| [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg) | Video and audio processing | 69,892 | 2026-12-19 | Active | LGPL-2.1+ (GPL when built with GPL parts) | Yes | USE |
| [Zulko/moviepy](https://github.com/Zulko/moviepy) | Python video editing | 15,353 | 2026-08-26 | Slower | MIT | Yes | NOT USED |
| [OpenShot/libopenshot](https://github.com/OpenShot/libopenshot) | Video editing library | 1,599 | 2026-12-10 | Active | LGPL-3.0 | Yes | NOT USED |
| [mifi/lossless-cut](https://github.com/mifi/lossless-cut) | Lossless trimming app | 47,280 | 2026-12-16 | Active | GPL-2.0 | As a separate program only | REFERENCE ONLY |
| [openai/whisper](https://github.com/openai/whisper) | Speech to text | 115,116 | 2026-08-31 | Slower | MIT | Yes | NOT USED |
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Fast speech to text | 27,615 | 2026-12-17 | Active | MIT | Yes | USE |
| [hexgrad/kokoro](https://github.com/hexgrad/kokoro) | Small natural TTS | 10,899 | 2025-08-06 | Quiet | Apache-2.0 | Yes | LATER |
| [coqui-ai/TTS](https://github.com/coqui-ai/TTS) | TTS toolkit | 46,346 | 2024-08-16 | Quiet | MPL-2.0 | Yes | NOT USED |
| [myshell-ai/OpenVoice](https://github.com/myshell-ai/OpenVoice) | Voice cloning | 38,455 | 2025-04-19 | Quiet | MIT | Yes | NOT USED |
| [facebookresearch/audiocraft](https://github.com/facebookresearch/audiocraft) | Music generation | 24,057 | 2026-03-03 | Quiet | MIT | Yes | NOT USED |
| [snakers4/silero-vad](https://github.com/snakers4/silero-vad) | Voice activity detection | 10,932 | 2026-11-26 | Active | MIT | Yes | USE |
| [pyannote/pyannote-audio](https://github.com/pyannote/pyannote-audio) | Who speaks when | 10,919 | 2026-12-03 | Active | MIT | Yes | LATER |
| [fabricjs/fabric.js](https://github.com/fabricjs/fabric.js) | Canvas library | 31,596 | 2026-12-19 | Active | MIT | Yes | NOT USED |
| [konvajs/konva](https://github.com/konvajs/konva) | Canvas engine for the carousel editor | 15,398 | 2026-12-09 | Active | MIT | Yes | USE |
| [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) | Whiteboard | 137,673 | 2026-12-18 | Active | MIT | Yes | NOT USED |
| [tldraw/tldraw](https://github.com/tldraw/tldraw) | Canvas SDK | 51,901 | 2026-12-18 | Active | tldraw license (production needs a licence) | Paid licence | NOT USED |
| [GrapesJS/grapesjs](https://github.com/GrapesJS/grapesjs) | Web page builder | 26,533 | 2026-12-16 | Active | BSD-3-Clause (packages/core) | Yes | NOT USED |
| [penpot/penpot](https://github.com/penpot/penpot) | Design platform | 63,614 | 2026-12-19 | Active | MPL-2.0 | Yes | REFERENCE ONLY |
| [qdrant/qdrant](https://github.com/qdrant/qdrant) | Vector database | 36,090 | 2026-12-18 | Active | Apache-2.0 | Yes | LATER |
| [chroma-core/chroma](https://github.com/chroma-core/chroma) | Vector database | 29,910 | 2026-12-18 | Active | Apache-2.0 | Yes | NOT USED |
| [pgvector/pgvector](https://github.com/pgvector/pgvector) | Vectors inside Postgres | 24,062 | 2026-12-18 | Active | PostgreSQL License | Yes | LATER |
| [run-llama/llama_index](https://github.com/run-llama/llama_index) | RAG framework | 53,300 | 2026-12-17 | Active | MIT | Yes | NOT USED |
| [mem0ai/mem0](https://github.com/mem0ai/mem0) | Memory layer for agents | 70,712 | 2026-12-16 | Active | Apache-2.0 | Yes | REFERENCE ONLY |
| [firecrawl/firecrawl](https://github.com/firecrawl/firecrawl) | Website to markdown | 221,851 | 2026-12-18 | Active | AGPL-3.0 | Only as an unmodified separate service | OPTIONAL SERVICE |
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | Copy-in React components | 131,011 | 2026-12-19 | Active | MIT | Yes | REFERENCE ONLY |
| [radix-ui/primitives](https://github.com/radix-ui/primitives) | Accessible UI primitives | 19,836 | 2026-12-17 | Active | MIT | Yes | REFERENCE ONLY |
| [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | CSS framework | 99,199 | 2026-12-09 | Active | MIT | Yes | USE |
| [motiondivision/motion](https://github.com/motiondivision/motion) | React animation | 36,968 | 2026-12-15 | Active | MIT | Yes | LATER |
| [recharts/recharts](https://github.com/recharts/recharts) | Charts | 27,943 | 2026-12-18 | Active | MIT | Yes | NOT USED |
| [apache/echarts](https://github.com/apache/echarts) | Charts | 67,982 | 2026-12-15 | Active | Apache-2.0 | Yes | LATER |
| [fullcalendar/fullcalendar](https://github.com/fullcalendar/fullcalendar) | Calendar | 20,842 | 2026-12-17 | Active | MIT | Yes | NOT USED |
| [TanStack/table](https://github.com/TanStack/table) | Table logic | 28,734 | 2026-12-18 | Active | MIT | Yes | LATER |
| [openai/openai-python](https://github.com/openai/openai-python) | OpenAI SDK | 32,411 | 2026-12-19 | Active | Apache-2.0 | Yes | NOT USED |
| [anthropics/anthropic-sdk-python](https://github.com/anthropics/anthropic-sdk-python) | Claude SDK | 4,187 | 2026-12-18 | Active | Apache-2.0 | Yes | NOT USED |
| [googleapis/python-genai](https://github.com/googleapis/python-genai) | Gemini SDK | 4,157 | 2026-12-18 | Active | Apache-2.0 | Yes | NOT USED |
| [groq/groq-python](https://github.com/groq/groq-python) | Groq SDK | 623 | 2026-09-04 | Slower | Apache-2.0 | Yes | NOT USED |
| [googleapis/google-api-python-client](https://github.com/googleapis/google-api-python-client) | Google APIs | 9,000 | 2026-12-15 | Active | Apache-2.0 | Yes | NOT USED |
| [meta/facebook-python-business-sdk](https://github.com/meta/facebook-python-business-sdk) | Meta Marketing API | 1,637 | 2026-12-18 | Active | Meta Platform licence (use only with Meta APIs) | Only with Meta APIs | REFERENCE ONLY |
| [xyflow/xyflow](https://github.com/xyflow/xyflow) | Node editor | 39,440 | 2026-12-17 | Active | MIT | Yes | LATER |
| [lovell/sharp](https://github.com/lovell/sharp) | Image processing in Node | 32,935 | 2026-12-18 | Active | Apache-2.0 | Yes | USE |
| [parallax/jsPDF](https://github.com/parallax/jsPDF) | PDF creation | 31,318 | 2026-12-15 | Active | MIT | Yes | NOT USED |
| [rany2/edge-tts](https://github.com/rany2/edge-tts) | Uses the Edge read-aloud service | 12,866 | 2026-12-17 | Active | LGPL-3.0 (srt.py MIT) | Yes | NOT USED |
| [rhasspy/piper](https://github.com/rhasspy/piper) | Local TTS | 11,349 | 2025-08-26 | Archived | MIT | Yes | NOT USED |
| [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) | Local TTS | 6,686 | 2026-12-18 | Active | GPL-3.0 | As a separate program only | OPTIONAL SERVICE |
| [WyattBlue/auto-editor](https://github.com/WyattBlue/auto-editor) | Cuts silence | 6,502 | 2026-12-19 | Active | Unlicense | Yes | LATER |
| [dip/cmdk](https://github.com/dip/cmdk) | Command menu | 13,368 | 2025-10-29 | Quiet | MIT | Yes | REFERENCE ONLY |
| [clauderic/dnd-kit](https://github.com/clauderic/dnd-kit) | Drag and drop | 17,952 | 2026-12-18 | Active | MIT | Yes | NOT USED |
| [pmndrs/zustand](https://github.com/pmndrs/zustand) | Small state store | 59,136 | 2026-12-14 | Active | MIT | Yes | USE |
| [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) | Whisper in C++ | 56,253 | 2026-12-11 | Active | MIT | Yes | REFERENCE ONLY |
| [ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) | Local LLM runtime | 139,829 | 2026-12-19 | Active | MIT | Yes | OPTIONAL SERVICE |
| [brightbeanxyz/brightbean-studio](https://github.com/brightbeanxyz/brightbean-studio) | Social management suite | 2,736 | 2026-12-17 | Active | AGPL-3.0 | Only as an unmodified separate service | REFERENCE ONLY |
| [fastify/fastify](https://github.com/fastify/fastify) | API server | 37,525 | 2026-12-19 | Active | MIT | Yes | USE |
| [valkey-io/valkey](https://github.com/valkey-io/valkey) | Redis-compatible store | 28,086 | 2026-12-19 | Active | BSD-3-Clause | Yes | USE |
| [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | SVG icons | 26,612 | 2026-12-17 | Active | ISC | Yes | USE |
| [Stuk/jszip](https://github.com/Stuk/jszip) | ZIP in browser | 10,407 | 2026-09-09 | Slower | MIT or GPL-3.0 | Yes | NOT USED |
| [rbren/rss-parser](https://github.com/rbren/rss-parser) | RSS parsing | 1,532 | 2026-08-25 | Slower | MIT | Yes | LATER |
| [Breakthrough/PySceneDetect](https://github.com/Breakthrough/PySceneDetect) | Scene cut detection | 5,852 | 2026-12-05 | Active | BSD-3-Clause | Yes | USE |

## Fit for this project

| Repository | Hardware | API needs | Effort | Security | Reusable part | Pros | Cons |
|---|---|---|---|---|---|---|---|
| gitroomhq/postiz-app | Small server, Postgres, Redis | Each network's developer app | High | Stores OAuth tokens | Ideas only: provider list, approval states | Very complete and active | AGPL: copying code would force our source open |
| inovector/mixpost | Small server | Network apps | High (PHP) | Stores tokens | Ideas: calendar, queue | Clean product | AGPL; different stack |
| Socioboard-developers/Socioboard-5.0 | Server | Network apps | High | Old dependencies | Nothing | Broad feature list | GPL; small community |
| n8n-io/n8n | 1-2 GB RAM | Per connector | Low over webhooks | Holds credentials; keep private | Call our API by webhook | Huge connector list | Cannot be offered as a hosted product |
| activepieces/activepieces | 1-2 GB RAM | Per connector | Medium | Holds credentials | Webhook bridge | MIT core | Another service to run |
| triggerdotdev/trigger.dev | Several containers | None | Medium | Payloads may hold data | Retry ideas | Good developer tools | Heavy next to BullMQ |
| taskforcesh/bullmq | Tiny | None | Already in use | No secrets in payloads | Queues, retries, delays | Fast and proven | Redis must persist |
| temporalio/temporal | 2+ GB RAM | None | High | Extra cluster | Long agent runs | Very reliable | Too heavy for this PC |
| langchain-ai/langchain | Light | LLM keys | Medium | Wide dependency tree | Nothing | Large ecosystem | Layers over simple HTTP calls |
| langchain-ai/langgraph | Light | LLM keys | Medium | Tool permissions | State-graph pattern | Human-in-the-loop support | Python first |
| crewAIInc/crewAI | Light | LLM keys | Medium | Agents can run tools | Role and task structure | Easy mental model | Token hungry on free quotas |
| microsoft/autogen | Light | LLM keys | Medium | Code execution | Nothing | Well documented | ARCHIVED |
| BerriAI/litellm | ~500 MB RAM | LLM keys | Low | A proxy holding every key is a target | Price and limit mapping idea | Covers every provider | Extra Python service |
| vercel/ai | None | LLM keys | Low | Fine | Streaming patterns | Good developer experience | Our adapters already exist |
| ollama/ollama | 8 GB+ RAM for 3-4B models | None | Low: adapter built in | Bind to localhost only | Local provider | Free and private | Slow on this CPU |
| open-webui/open-webui | 2 GB | Optional | Medium | User accounts | Nothing | Polished | Branding clause |
| FlowiseAI/Flowise | 1 GB | LLM keys | Medium | Large surface | Nothing | Visual | ARCHIVED |
| langgenius/dify | 4 GB+ | LLM keys | High | Large surface | Nothing | Full platform | Licence blocks multi-tenant service |
| Comfy-Org/ComfyUI | NVIDIA GPU 8 GB+ | None | Medium over HTTP | Custom nodes run code | Image engine on a GPU box | Most flexible | GPL; no GPU here |
| AUTOMATIC1111/stable-diffusion-webui | NVIDIA GPU | None | Medium | Extensions run code | Nothing | Popular | AGPL and slowing down |
| huggingface/diffusers | GPU | None | Medium | Load safetensors only | GPU worker | Very active | Too slow on this CPU |
| black-forest-labs/flux | GPU 12-24 GB | None | Medium | Fine | schnell through hosted APIs | Very good quality | Only schnell is free for commercial use |
| invoke-ai/InvokeAI | GPU | None | High | Fine | Canvas ideas | Permissive licence | Needs GPU |
| lllyasviel/ControlNet | GPU | None | High | Fine | Via diffusers | Layout control | Old reference code |
| xinntao/Real-ESRGAN | CPU slow, GPU good | None | Medium | Fine | Upscale job | Good results | No update for long |
| danielgatis/rembg | CPU fine with u2netp | None | Low | Pin the model checksum | u2netp method | Works on CPU | Average on fine hair |
| facebookresearch/sam2 | GPU | None | High | Fine | Object cut-outs | Excellent masks | Heavy |
| pollinations/pollinations | None | Key from enter.pollinations.ai | Low | Prompts leave the PC | HTTP API | Many models behind one key | Keyless API answered 503 and 402 in our test |
| Wan-Video/Wan2.1 | GPU 8 GB+ for 1.3B | None | High | Fine | GPU worker | Open licence | Not possible on this PC |
| Wan-Video/Wan2.2 | GPU 24 GB | None | High | Fine | GPU worker | Strong quality | Needs a big GPU |
| Lightricks/LTX-Video | GPU 12 GB+ | None | High | Fine | GPU worker | Fast | Weights have their own licence |
| Tencent-Hunyuan/HunyuanVideo | GPU 45 GB+ | None | High | Fine | Nothing | Quality | Regional licence limits |
| zai-org/CogVideo | GPU 12 GB+ | None | High | Fine | 2b model | Open 2b model | 5b weights have a custom licence |
| remotion-dev/remotion | CPU | None | Medium | Headless Chrome | Nothing | Great API | Company licence above its size limit |
| FFmpeg/FFmpeg | CPU | None | Already in use | Fixed arguments, probed files only | Carousel MP4, resize, subtitles | Does everything | Must stay a separate program |
| Zulko/moviepy | CPU | None | Low | Fine | Nothing | Simple | Slower than direct FFmpeg |
| OpenShot/libopenshot | CPU | None | High | Fine | Nothing | Mature | Hard to build on Windows |
| mifi/lossless-cut | CPU | None | Not planned | Fine | FFmpeg flag ideas | Excellent tool | GPL desktop app |
| openai/whisper | CPU slow | None | Low | Fine | Model weights | Urdu support | Slower than faster-whisper |
| SYSTRAN/faster-whisper | CPU int8 (small) | None | Already installed | Fine | Subtitles, Urdu and English | Quick on CPU | Urdu needs human checking |
| hexgrad/kokoro | CPU | None | Medium | Fine | English narration | 82M parameters | No Urdu voice |
| coqui-ai/TTS | GPU better | None | High | Fine | Nothing | Many models | Unmaintained; XTTS weights non-commercial |
| myshell-ai/OpenVoice | GPU better | None | High | Consent risk | Nothing | MIT | Cloning only with written consent |
| facebookresearch/audiocraft | GPU | None | High | Fine | Nothing | Good quality | Weights are non-commercial |
| snakers4/silero-vad | CPU | None | Bundled with faster-whisper | Fine | Silence removal | Tiny and accurate | None that matter |
| pyannote/pyannote-audio | GPU better | HF token | Medium | Gated models | Interview subtitles | Accurate | Gated weights |
| fabricjs/fabric.js | Browser | None | Medium | Fine | Nothing | Good text editing | No React layer |
| konvajs/konva | Browser | None | Medium | Uploaded SVG must be cleaned | Stage, transformer, export | React bindings | Limited rich text in one box |
| excalidraw/excalidraw | Browser | None | Medium | Fine | Nothing | MIT | Wrong visual style |
| tldraw/tldraw | Browser | Licence key | Low | Fine | Nothing | Superb editor | Paid for production |
| GrapesJS/grapesjs | Browser | None | Medium | Fine | Nothing | BSD | Builds pages, not slides |
| penpot/penpot | 4 GB+ | None | High | Fine | Design token ideas | Open Figma alternative | Separate product |
| qdrant/qdrant | 1 GB+ | None | Medium | Keep private | If pgvector gets slow | Fast | One more service |
| chroma-core/chroma | 1 GB | None | Medium | Keep private | Nothing | Easy | pgvector keeps row-level security |
| pgvector/pgvector | Small | None | Low | Same isolation as other tables | Company memory search | One database | Needs the pgvector image |
| run-llama/llama_index | Light | LLM keys | Medium | Large tree | Nothing | Many loaders | Not needed for small knowledge bases |
| mem0ai/mem0 | Light | LLM keys | Medium | Stores personal data | Add, update, ignore pattern | Good idea | Extra LLM calls cost quota |
| firecrawl/firecrawl | 4 GB+ self-hosted | Key if hosted | Low | Respect robots and terms | Optional import | Clean output | AGPL; hosted plan is paid |
| shadcn-ui/ui | None | None | Low | Fine | Accessibility patterns | MIT | We want our own look |
| radix-ui/primitives | None | None | Low | Fine | Dialog and menu behaviour | MIT | Native elements cover our need |
| tailwindlabs/tailwindcss | None | None | Already in use | Fine | Design tokens | MIT | None |
| motiondivision/motion | None | None | Low | Fine | Page transitions | MIT | CSS covers current motion |
| recharts/recharts | None | None | Low | Fine | Nothing yet | MIT | Our few charts are small SVG parts |
| apache/echarts | None | None | Medium | Fine | Large analytics screens | Powerful | Big bundle |
| fullcalendar/fullcalendar | None | None | Medium | Fine | Nothing | MIT core | Timeline views are paid |
| TanStack/table | None | None | Low | Fine | Large report tables | MIT | Not needed yet |
| openai/openai-python | None | Key | Low | Fine | API shapes | Official | We call HTTP from TypeScript |
| anthropics/anthropic-sdk-python | None | Key | Low | Fine | API shapes | Official | One provider-neutral adapter kept |
| googleapis/python-genai | None | Key | Low | Fine | API shapes | Official | Same |
| groq/groq-python | None | Key | Low | Fine | Rate-limit headers | Official | OpenAI-compatible HTTP is enough |
| googleapis/google-api-python-client | None | OAuth | Medium | OAuth scopes | YouTube upload flow | Official | HTTP from the worker is enough |
| meta/facebook-python-business-sdk | None | Meta app | Medium | Token scopes | Endpoint names | Official | Ads focused |
| xyflow/xyflow | Browser | None | Medium | Fine | Automation builder canvas | MIT | None |
| lovell/sharp | CPU | None | Low | Limit input pixels | Resize, crop, watermark | Very fast | Native binary |
| parallax/jsPDF | Browser | None | Low | Fine | Nothing | MIT | pdf-lib embeds images more simply |
| rany2/edge-tts | None | None | Low | Unofficial endpoint | Nothing | Good Urdu voices | Not an official API |
| rhasspy/piper | CPU | None | Medium | Fine | MIT voices | Fast | ARCHIVED; moved to piper1-gpl |
| OHF-Voice/piper1-gpl | CPU | None | Medium | Fine | Separate process | Fast on CPU | GPL; each voice has its own licence |
| WyattBlue/auto-editor | CPU | None | Low | Fine | Silence cut | Public domain | None |
| dip/cmdk | None | None | Low | Fine | Keyboard behaviour | MIT | Quiet for a year |
| clauderic/dnd-kit | None | None | Medium | Fine | Nothing | MIT | Native drag events are enough |
| pmndrs/zustand | None | None | Low | Fine | Editor state with undo | MIT | None |
| ggml-org/whisper.cpp | CPU | None | Medium | Fine | Alternative engine | MIT | faster-whisper already works |
| ggml-org/llama.cpp | CPU or GPU | None | Low: OpenAI-compatible | Localhost only | Custom endpoint provider | MIT | Slow on this CPU |
| brightbeanxyz/brightbean-studio | Server | Network apps | High | Stores tokens | Ideas only | Active | AGPL |
| fastify/fastify | Tiny | None | Already in use | Good defaults | API | MIT | None |
| valkey-io/valkey | Tiny | None | Already in use | Private network | Queues | BSD | None |
| lucide-icons/lucide | None | None | Already in use | Fine | UI and carousel icons | ISC | None |
| Stuk/jszip | None | None | Low | Fine | Nothing | MIT option | fflate is smaller and faster |
| rbren/rss-parser | None | None | Low | Limit size, guard URLs | News feeds | MIT | None |
| Breakthrough/PySceneDetect | CPU | None | Already installed | Fine | Scene splits | Accurate | None |
