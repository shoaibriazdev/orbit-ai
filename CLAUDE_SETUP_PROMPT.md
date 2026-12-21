# Prompt for Claude: set up Orbit AI on a new Windows PC

Copy everything in the box below and paste it into Claude Code on the new PC.

```text
Set up Orbit AI on this Windows PC from https://github.com/shoaibriazdev/orbit-ai.
Talk to me in simple Roman Urdu. I am not a programmer, so tell me only what I must click or type.

Steps:
1. Check what is already installed: Git, Node.js 20+, Docker Desktop, FFmpeg, Python 3.12.
   Install only the missing ones with winget:
   winget install Git.Git
   winget install OpenJS.NodeJS.LTS
   winget install Docker.DockerDesktop
   winget install Gyan.FFmpeg
   winget install Python.Python.3.12
   If Docker was just installed, tell me to restart the PC and open Docker Desktop once, then continue.
2. Clone the code into Documents:
   git clone https://github.com/shoaibriazdev/orbit-ai.git
3. Read INSTALLATION.md and README.md in the project, then run setup.bat (scripts\windows\setup.ps1).
   It makes .env with new secrets, installs packages, prepares the database, installs speech to text
   for video captions, and starts Orbit at http://localhost:3000.
   If a step fails, read the logs in data\run (api.err.log, web.err.log) and fix the cause.
4. When http://localhost:3000/api/health answers {"ok":true,...}, tell me to open
   http://localhost:3000 and create my account myself. Then run add-companies.bat.
5. Check the new parts open: /video, /reels, /voice, /automation.
   Check http://127.0.0.1:8000/health shows "transcribe":"implemented" and fasterWhisper true.
6. For the AI Assistant button: check that Claude Code is installed (`claude --version`),
   then tell me to run `claude auth login` myself.
7. At the end, tell me in a short Roman Urdu list what works and what is still missing.

Rules you must follow:
- Never ask me for API keys, passwords or tokens in chat, and never type them yourself.
  I add AI keys myself in Orbit's API Management page.
- Never put keys in .env, in code or in Git. Never commit or push .env, data\ or backups.
- Never delete any file, folder, database or backup. Rename or move it instead and tell me.
- Do not push anything to GitHub unless I ask.
- Do not connect social accounts, publish posts or turn on any paid service by yourself.
- If I want my old data (posts, pictures, videos, companies) from my other PC, I will bring a backup
  file from data\backups and the old .env on a USB drive. Then follow "Put a backup back" in
  INSTALLATION.md, which makes a new database next to the old one and deletes nothing.
```

## What GitHub does not hold
- Your posts, pictures, videos, companies and saved keys. They stay on the old PC, in the database and the `data` folder.
- The `.env` file. Without the old `.env` (its `MASTER_KEY`), keys saved on the old PC cannot be read on the new one.
- Your Claude Code sign-in and your AI keys.

Move a backup and `.env` only by USB drive, never by chat or email.
