# Install Orbit AI on a Windows PC

## What you need
Windows 10 or 11, about 5 GB of free space, and these free programs:

| Program | Install command |
|---|---|
| Node.js 20 or newer | `winget install OpenJS.NodeJS.LTS` |
| Docker Desktop | `winget install Docker.DockerDesktop` |
| FFmpeg (Video Studio, Reels, voiceovers, carousel videos) | `winget install Gyan.FFmpeg` |
| Python 3.12 (video checks and captions from speech) | `winget install Python.Python.3.12` |

The first time a video gets captions, Orbit downloads the free Whisper speech model (about 500 MB) once.

Restart the PC after the first Docker installation.

## Install
1. Double-click `setup.bat`. It makes a `.env` file with new secrets, installs packages, prepares the database and opens http://localhost:3000.
2. Create your account in the browser.
3. Double-click `add-companies.bat` to add Healthrix, Accredited Billing and Pulse Pakistan. Companies that are already there are not changed.
4. Open **API Management** and add your AI keys. Never put keys in chat, in `.env` or in the code.

Keep a private copy of `.env`. Without its `MASTER_KEY`, the saved AI keys cannot be read.

## Every day

| File | What it does |
|---|---|
| `start.bat` | Starts Orbit. It first backs up the database when the database needs a change |
| `stop.bat` | Stops Orbit. The databases keep running |
| `backup.bat` | Saves the database and files in `data\backups` and reads the backup back |
| `update.bat` | Makes a backup, gets new code if there is an online copy, and starts again |

Nothing in these files deletes your data.

## Put a backup back
This makes a new database next to the old one, so nothing is lost. Run the commands in PowerShell in the project folder and use your own file name.

```powershell
docker cp data\backups\aisos-DATE.dump aisos-pg:/tmp/restore.dump
```
```powershell
docker exec aisos-pg psql -U postgres -c "create database aisos_restored owner aisos_owner"
```
```powershell
docker exec aisos-pg pg_restore -U postgres -d aisos_restored /tmp/restore.dump
```
Then stop Orbit, change `/aisos` to `/aisos_restored` at the end of `DATABASE_URL` in `.env`, and start Orbit. Backups then follow the database named in `.env`.
The files are in `files-DATE.tar`; unpack it into `data`.

## If something does not work
- The program logs are in `data\run`. Start with `api.err.log` and `web.err.log`.
- "Port 3000 is used by another program": close the program named in the message.
- Orbit does not start with Windows. Run `start.bat` after a restart.

## On another PC, such as the office
The code is on GitHub: https://github.com/shoaibriazdev/orbit-ai

1. Install the programs above and Git (`winget install Git.Git`).
2. Get the code: `git clone https://github.com/shoaibriazdev/orbit-ai.git`
3. Open the folder in Claude Code and ask it to run `setup.bat`, or double-click it yourself.
4. Create the account, run `add-companies.bat`, and add the AI keys in API Management on that PC.
5. For the AI Assistant button: install Claude Code and sign in once with `claude auth login`.

GitHub has only the code. Your posts, pictures, videos, companies and saved keys stay on this PC, in the database and the `data` folder, and `.env` is never uploaded. To move them, copy a backup from `data\backups` and `.env` to the other PC by hand (a USB drive, not chat or email), then follow "Put a backup back" above.

GitHub has the code only. The database, the uploaded files, `.env` and the saved keys stay on the PC where they were made, so the new PC starts empty: create an account, run `add-companies.bat` and add the keys again. Never put keys or `.env` on GitHub.

To get the newest code later, run `update.bat`. It downloads new code when the folder came from GitHub.
