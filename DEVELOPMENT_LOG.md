# Development log

## 2026-12-19: first working release
- Backend: company roles, AI provider choice with free mode, campaigns, posts, approvals, designs and pictures (`325830a`).
- Dashboard, studios, calendar, approvals and media screens (`51a636f`).
- Browser tests, Windows files, Docker files (`825a9e5`).
- Installed on the real database after a backup that was restored and checked. The three companies were added.
- Social accounts connect by logging in on the platform. Logins are renewed before they run out where the platform allows it.

Problems found by testing and fixed:
- A background refresh, such as adding a comment, could wipe unsaved text in the post editor.
- The dashboard could show an error in dark mode when a page opened.
- Analytics and Settings were wider than a phone screen.
- Custom AI providers could not make pictures.
- On a server, company logos would have been lost because the setup step had no file storage.

## Earlier
Foundation, two-step sign-in, read-only YouTube trial and the rough-cut video tool. See `git log`.
