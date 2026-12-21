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
| Claude panel inside Orbit (Claude Code on this PC) | Working with a stand-in | API and browser tests. **Not tried with real Claude yet: Claude Code on this PC needs `claude auth login`** |
| Trends and news from public feeds | Working with a stand-in feed | API and browser tests. **No real Google Trends or news feed checked on this PC yet** |
| Publishing queue | By hand only | Browser test. Orbit never posts by itself |
| Analytics | Own posts and AI use only | No audience numbers yet |
| Windows files: start, stop, update, backup | Working | Run on this PC. A backup was restored and checked |
| Server setup with Docker | Images build, not started yet | See KNOWN_ISSUES.md |
| Video, Reels, Voice, Automation, Inbox, Competitors, Hashtags, SEO, Agents, Reports | **Not built** | Marked "Later" in the menu |

Tests: 74 of 74 unit and API tests and 14 of 14 browser tests passed.
