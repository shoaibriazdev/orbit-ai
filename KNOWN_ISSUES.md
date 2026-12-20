# Known issues

- The clock of this PC was about 1 hour 30 minutes behind on 2026-12-20. Reminders come late and two-step codes can fail until it is synced (Windows Settings, Time & language, Date & time, Sync now).
- No real AI key and no real social account has been used yet.
- The steps for the developer apps follow each platform's documentation. They were not tried with a real app, and the platforms change their pages often.
- Threads needs an https address, so it cannot connect while Orbit runs on this PC.
- Server setup: the dashboard image builds. The API and worker images did not build yet, because of a lost connection and then the wrong PC clock. The full set was never started.
- setup.bat was not run from start to finish on a clean PC.
- The existing database containers on this PC listen on the whole network with a simple password. New ones listen on this PC only.
- ABC Billing: the website shows both Suite 111 and Suite 101. Confirm the right one.
- Testimonials on the Healthrix and ABC sites look like placeholders (the same "James Carter" on both). They were not used.
