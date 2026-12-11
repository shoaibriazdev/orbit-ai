# Security Plan

**Status:** design controls for Milestone 1 onwards. Every control below has a test or a check named in TASKS.md.

## 1. Assets to protect

Social platform OAuth tokens · AI provider API keys · client brand data and unpublished content · uploaded videos · inbox messages (may contain customer personal data) · audit logs · billing/usage data.

## 2. Threats and controls

| Threat | Control |
|---|---|
| Cross-tenant data access | PostgreSQL RLS on every tenant table; app DB role without BYPASSRLS; per-request `SET LOCAL app.org_id`; automated cross-tenant test suite in CI. |
| Token / secret theft from DB | Envelope encryption: per-org data key (AES-256-GCM) wrapped by a master key from env/KMS (`MASTER_KEY` never stored in DB). Tokens decrypted only inside the worker that uses them, never returned by the API, never logged. Key rotation script. |
| Path traversal on media serving (lesson from Postiz CVE-2026-19264) | No route serves files by user-supplied path. Media is fetched by **asset ID** → permission check → short-lived signed S3 URL. Object keys are generated server-side. |
| SSRF via webhooks, RSS, "import from URL", link previews (lesson from Postiz SSRF CVEs) | One outbound HTTP client for user-supplied URLs: https only, DNS resolved once and pinned, private/loopback/link-local/metadata IP ranges blocked, **redirects re-validated hop by hop**, size + time limits. Platform API calls use a separate client with an allow-list of official API hosts. |
| Forged sessions / never-expiring tokens | Short-lived session tokens with rotation and server-side revocation; session list + "log out all devices"; 2FA (TOTP/passkeys) required for owner/admin. |
| Forged platform webhooks | Verify signatures (Meta `X-Hub-Signature-256` HMAC with app secret, constant-time compare), verify challenge tokens, reject stale timestamps, dedupe by event ID. |
| Unverified payment / billing callbacks (lesson from Postiz CVE-2026-48799) | If billing is added: verify provider signatures and re-fetch payment status from the provider API before changing a plan. |
| XSS → account takeover | React escaping by default; no `dangerouslySetInnerHTML` for user/AI content; strict CSP; sanitize rich text with an allow-list; HttpOnly + SameSite cookies; CSRF protection on cookie-auth routes. |
| Prompt injection (comments, DMs, web pages fed to AI) | Untrusted text is passed to the LLM as data in delimited blocks; agents can only call tools on their allow-list; any side-effecting tool call from content that came from outside needs policy match or human approval; outputs are schema-validated. |
| Runaway agents / cost | Per-agent and per-workspace budgets, rate limits, approval policies, global + per-org **autopilot kill switch** checked right before every external action. |
| Malicious uploads | File type sniffing, size/duration limits, ffprobe validation in an isolated container with no network, CPU/memory limits and timeouts; never pass user strings to a shell (use argument arrays). |
| Platform policy violations | Official APIs only; no browser automation or password logins; rate limits per platform; auto-reply only in policy-allowed modes; spam/duplicate detection before sending. |
| Supply-chain attacks | Lockfiles, `pnpm audit` / `pip-audit` in CI, Renovate with review, pinned Docker image digests, licence checker. |
| Data loss | Encrypted nightly backups + WAL, weekly automated restore test, documented restore runbook. |
| Insider misuse | Immutable audit log (append-only table, hash-chained) of logins, permission changes, token use, publishes, replies, AI spend, kill-switch changes. |

## 3. Secrets handling

- `.env.example` only in git; real `.env` is git-ignored and secret-scanned (gitleaks in pre-commit and CI).
- Production secrets via Docker secrets or the host's secret manager.
- AI provider keys can be set per workspace (BYO key) and are encrypted like OAuth tokens.

## 4. Personal data

Inbox data may include customer personal data. Retention period per workspace (default 12 months), export and delete-on-request per contact, and data-processing notes for each connected platform's terms.

## 5. Reporting vulnerabilities

Report privately to the project owner (contact to be added). Do not open public issues for security bugs.
