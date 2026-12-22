# Orbit AI: Social Media OS

One private dashboard that plans, writes, designs and schedules social media content for several companies. It runs on your own PC or server.
Proprietary and closed source. © Shoaib Riaz. All rights reserved.

**Start:** double-click `start.bat`, then open http://localhost:3000. First time: [INSTALLATION.md](INSTALLATION.md).

On another PC: see "On another PC" in [INSTALLATION.md](INSTALLATION.md).

## What works now
- Company workspaces for Healthrix, Accredited Billing & Consulting and Pulse Pakistan. Their facts, files and posts stay apart.
- AI campaigns and post writing, with approvals, a calendar and a publishing queue
- Carousel Studio with PNG, JPG, ZIP, PDF, MP4 and project file exports
- Image Studio and Media Library
- Video Studio: cut many parts, cut out pauses and "um"/"uh" words, captions from the speech or your own lines, 9:16 / 1:1 / 4:5 / 16:9 shapes, zoom, rotate, colour looks, words on screen, title, end text, logo, music, voiceover, cleaner sound and fades. It runs on this PC with FFmpeg and Whisper, and the original file is never changed
- Edit a video by asking: in the AI Assistant press **Add video**, choose or upload the raw video and write how you want it (for example "Reel bana do, umm aaa hata do, Urdu captions"). The assistant looks at the video, listens to it, plans the edit and makes it
- The AI Assistant works more like Claude itself: it searches the web and reads pages for research, looks at pictures you attach with **Add picture**, shows its answer word by word as it writes, keeps the chat after a page reload, and takes long messages
- Mode and model: the assistant panel has a Mode choice (Full, or Orbit only) and a Model choice (your default, Opus, Sonnet, Haiku)
- Full mode on the PC itself: when Orbit is opened at http://localhost:3000 on the PC where it runs, the AI Assistant also gets files and programs like Claude Code (FFmpeg, Python, scripts) in its own work folder `Documents\Orbit-Work` and the person's own files when asked, so it can edit videos and pictures, make Word, Excel and PDF files and more. It cannot delete (it moves to an archive folder), push code or shut down. Through the website domain it never gets full mode. Turn it off with `ORBIT_ASSISTANT_FULL=off` in `.env`
- Reels & Shorts: short vertical clips with big captions from a long video, at the moments Orbit finds or you choose
- Voice Studio: voiceovers from a script with the computer voices on this PC (on this PC only English voices are installed; no voice cloning)
- Automation Builder: rules like "every Monday at 9:00 write 3 LinkedIn drafts" or "when news about billing arrives, write a draft". Rules write drafts, ask for approval and notify people. They never approve, schedule or publish
- AI providers with encrypted keys, spending limits and a free mode

Orbit does not post to social accounts by itself yet. [FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md) lists every feature and its real state.

## Documents
| Document | What it covers |
|---|---|
| [INSTALLATION.md](INSTALLATION.md) | Windows setup, backup and restore |
| [CLAUDE_SETUP_PROMPT.md](CLAUDE_SETUP_PROMPT.md) | A prompt to give Claude Code on a new PC so it sets Orbit up |
| [VPS_DEPLOYMENT.md](VPS_DEPLOYMENT.md) | Running on a Linux server |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | What is built and how it was checked |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md), [NEXT_STEPS.md](NEXT_STEPS.md) | Open problems and planned work |
| [SOCIAL_CONNECT.md](SOCIAL_CONNECT.md) | How to connect social accounts |
| [API_STATUS.md](API_STATUS.md) | State of each AI and social connection |
| [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) | What changed and when |
| [docs/](docs) | Architecture, security, API, research and licences |

## Code layout
```
apps/web          Next.js dashboard
apps/api          Fastify API
apps/worker       background jobs
packages/core     encryption, passwords, permissions, platform list
packages/db       database changes and company separation rules
packages/ai       AI provider adapters
packages/engine   provider choice, campaigns, posts
packages/design   carousel templates and layout
services/media    Python media service
scripts/          Windows files, company data, browser tests
infra/            Docker files for a server
```

Developer checks: `npm run typecheck`, `npx vitest run`, and the browser tests described in [NEXT_STEPS.md](NEXT_STEPS.md).

## Claude inside Orbit (no API key)

The owner sees an **AI Assistant** button at the top of Orbit (the Orbit AI Assistant panel). It opens a chat panel, like the Claude extension in VS Code. It runs the Claude Code installed on this PC with your own Claude plan, and Claude works in Orbit with Orbit's tools only.

1. Install Claude Code on this PC and sign in once: open PowerShell and run `claude auth login`.
2. Start Orbit with `start.bat` and press **AI Assistant**.

It works only on the PC where Orbit runs, and only for the owner. The assistant can read the dashboard, notifications and campaigns, search Orbit, write and rewrite posts, copy and move posts, edit pictures, save company facts, add news sources, edit videos, make Reels and Shorts, make voiceovers, read what is said in a video, make and change automation rules, remove things to the archive (and bring them back) and open any page for you. Nothing is ever erased. It cannot approve, schedule or publish: when you ask, it shows you a button and you press it.

## Use Orbit from Claude

Orbit comes with a Claude Code plugin. It lets Claude plan campaigns, write and edit drafts, make carousels and pictures, read trends and news, and upload videos you edited.

1. In Orbit, open **Settings, Claude** and make a token. Paste the command Orbit shows into PowerShell, then restart Claude.
2. In Claude Code, type:
   ```
   /plugin marketplace add shoaibriazdev/orbit-ai
   /plugin install orbit@orbit-ai
   ```

Claude works as you, but it cannot approve, schedule, verify or publish posts, and it cannot change sign-in, keys, team members or social connections. Remove the token in Settings to take its access away.
