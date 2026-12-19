# Known issues

- The Windows files (setup, start, stop, update, backup, add-companies) are written but have **never been run**.
- The Docker files for a server were checked for form only. No image was built.
- The production build of the dashboard was not run after the latest changes.
- Phone test: queue and accounts were once 7 px too wide; run it again.
- The existing database containers on this PC listen on the whole network with a simple password. New ones listen on this PC only.
- ABC Billing: the website shows both Suite 111 and Suite 101. Confirm the right one.
- Testimonials on the Healthrix and ABC sites look like placeholders (the same "James Carter" on both). They were not used.
