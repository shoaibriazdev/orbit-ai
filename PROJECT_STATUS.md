# Orbit AI: project status (2026-12-19)

The first working release runs in a separate test copy on this PC. **It has not been installed on the real database yet.**

| Part | State | How it was checked |
|---|---|---|
| Dashboard, company switcher, search, light and dark | Working | Browser tests and screenshots |
| Three company workspaces with brand kits | Working in the test copy | Browser tests, company separation test |
| AI providers, free mode, limits, encrypted keys | Working with a test stub only | Unit tests and browser test. **No real AI key was used** |
| Campaigns and post editor | Working with the stub | Browser tests |
| Carousel Studio: editing, PNG, JPG, ZIP, PDF, MP4, project file | Working | Browser test opens each exported file |
| Image Studio: editing, background removal | Working | Browser test. AI pictures with the stub only |
| Media library, approvals, scheduling | Working | Browser tests |
| Calendar drag and undo | Working | Browser test. Other views: screenshots only |
| Publishing queue | By hand only | Opens without errors. Orbit never posts by itself |
| Analytics | Own posts and AI use only | No audience numbers until accounts are connected |
| Video, Reels, Voice, Automation, Inbox, Competitors, Trends, News, Hashtags, SEO, Agents, Reports | **Not built** | Marked "Later" in the menu |

Unit and API tests: 69 of 69 passed. Every browser test has passed at least once, except "every screen on a phone":
in its last run the queue and accounts pages were 7 px too wide. A check afterwards found nothing too wide.
