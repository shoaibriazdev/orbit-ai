# Orbit AI: project status (2026-12-21)

The first working release is installed on this PC, at http://localhost:3000. It has the three companies.

| Part | State | How it was checked |
|---|---|---|
| Dashboard, company switcher, search, light and dark | Working | Browser tests and screenshots |
| Three company workspaces with brand kits | Working | Browser tests, company separation test |
| AI providers, free mode, limits, encrypted keys | Working with a stand-in only | Unit tests and browser test. **No real AI key was used** |
| Connect social accounts by logging in | Working with a stand-in only | API and browser tests. **No real account was connected** |
| Campaigns and post editor | Working with the stand-in | Browser tests |
| Carousel Studio: editing, PNG, JPG, ZIP, PDF, MP4, project file | Working | Browser test opens each exported file |
| Image Studio: editing, background removal | Working | Browser test. AI pictures with the stand-in only |
| Media library, approvals, scheduling | Working | Browser tests |
| Calendar drag and undo | Working | Browser test. Other views: screenshots only |
| Claude connection (MCP server and plugin) | Working | API tests and a browser test that runs the plugin's own server. Claude can write drafts, never approve, schedule or publish |
| Claude panel inside Orbit (Orbit AI Assistant) | Working | API and browser tests with a stand-in, and used with real Claude on this PC |
| Video Studio (edit, captions, reframe, title, logo, music, voiceover) | Working | API test and browser test make a real 9:16 video with FFmpeg. Captions: Whisper checked on a test clip; the media service must run |
| Edit a video by asking the AI Assistant (raw video plus a wish in words) | Working | API test (look, many cuts, text, colour, own captions) and a browser test through the assistant panel with the stand-in |
| AI Assistant: web search and pages, looking at pictures, live words, chat kept after reload, long messages | Working | API test (picture look) and browser test with the stand-in (picture, live words, reload) |
| AI Assistant full mode, only when opened on the PC itself (files, commands, FFmpeg, Python in Documents\Orbit-Work; no delete, push or shutdown) | Working | Unit test of the PC-only check, browser test (on for localhost, off through a Cloudflare tunnel), real Claude Code check that delete is refused |
| Reels & Shorts | Working | Same engine as Video Studio. Picking moments by itself needs the media service (speech to text) |
| Voice Studio | Partly | Works with the Windows voices on this PC: English only (David, Zira). No Urdu voice installed. No voice cloning |
| Automation Builder | Working | API tests (timing, refusals, a rule that sends drafts for approval) and a browser test. Rules never approve, schedule or publish |
| Trends and news from public feeds | Working with a stand-in feed | API and browser tests. **No real Google Trends or news feed checked on this PC yet** |
| Publishing queue | By hand only | Browser test. Orbit never posts by itself |
| Analytics | Own posts and AI use only | No audience numbers yet |
| Windows files: start, stop, update, backup | Working | Run on this PC. A backup was restored and checked |
| Server setup with Docker | Images build, not started yet | See KNOWN_ISSUES.md |
| Inbox, Competitors, Hashtags, SEO, Agents, Reports | **Not built** | Marked "Later" in the menu. The inbox needs comment permissions from each platform |

Tests: 77 of 77 unit and API tests, 8 of 8 media service tests and 15 of 15 browser tests passed.
