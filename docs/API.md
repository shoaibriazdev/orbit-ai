# API reference (M1)

Base URL in the browser: `/api` (Next.js proxies to Fastify on port 4000). All state-changing requests need the header `x-aisos-csrf: 1`. Authentication is an HttpOnly session cookie. Errors: `{ "error": { "code", "message", "issues?" } }`.

## Auth
| Method | Path | Notes |
|---|---|---|
| GET | /auth/setup-status | `{ needsSetup }` |
| POST | /auth/setup | First run only: `{ name, email, password, orgName }` → platform admin + org, returns `requireAdmin2fa` for setup routing |
| POST | /auth/login | `{ email, password }` → `{ mfaRequired }` |
| POST | /auth/login/mfa | `{ code }` (after password step) |
| POST | /auth/logout | |
| GET | /auth/me | user + organizations + `requireAdmin2fa` enrollment policy |
| POST | /auth/password | `{ currentPassword, newPassword }` — signs out other sessions |
| GET | /auth/sessions · POST /auth/sessions/revoke-others | |
| POST | /auth/2fa/setup · /auth/2fa/enable · /auth/2fa/disable | TOTP |

## Organizations
| Method | Path | Permission |
|---|---|---|
| GET/POST | /orgs | signed in |
| GET/PATCH | /orgs/:orgId | org.read / org.members.manage |
| GET | /orgs/:orgId/overview | org.read |
| GET/POST | /orgs/:orgId/members | org.read / org.members.manage |
| PATCH | /orgs/:orgId/members/:userId | org.members.manage |
| POST | /orgs/:orgId/autopilot `{ stopped, reason? }` | autopilot.control |
| GET | /orgs/:orgId/audit?limit&before · /orgs/:orgId/audit/verify | audit.read |
| GET | /orgs/:orgId/jobs | org.read |

## Companies (workspaces), brand, knowledge base
| Method | Path | Permission |
|---|---|---|
| GET/POST | /orgs/:orgId/workspaces | workspace.read / workspace.create |
| GET/PATCH | /orgs/:orgId/workspaces/:wsId | workspace.read / workspace.update |
| PUT | /orgs/:orgId/workspaces/:wsId/brand | brand.update |
| GET/POST | /orgs/:orgId/workspaces/:wsId/kb | workspace.read / kb.write (+kb.verify to verify) |
| PATCH | /orgs/:orgId/workspaces/:wsId/kb/:itemId | kb.write — editing text clears verification |

## Media
| Method | Path | Permission |
|---|---|---|
| POST | /orgs/:orgId/workspaces/:wsId/media (multipart: file, license?, sourceUrl?) | media.upload |
| GET | /orgs/:orgId/workspaces/:wsId/media?kind | media.read |
| GET/PATCH | /orgs/:orgId/workspaces/:wsId/media/:assetId | media.read / media.upload — GET returns a 15-minute signed URL |
| POST | /orgs/:orgId/workspaces/:wsId/media/:assetId/archive `{ archived }` | media.archive |
| GET | /media-files/:orgId/:assetId?exp&sig | signed URL only |

## Social accounts
| Method | Path | Notes |
|---|---|---|
| GET | /orgs/:orgId/workspaces/:wsId/social | platform catalogue + accounts |
| POST | /orgs/:orgId/workspaces/:wsId/social/:provider/connect | YouTube returns { url } for read-only Google consent or 409 without configuration. Other providers return 501 |
| POST | /orgs/:orgId/workspaces/:wsId/social/accounts/:id/disconnect | wipes tokens |

GET /oauth/youtube/callback consumes session-bound state once within ten minutes. Register the browser-facing URL including /api in Google Cloud. The connected account receives only readChannel. The worker scans every ten minutes and attempts refresh inside fifteen minutes of expiry. Permanent rejection requires new consent. A network failure retries on the next scan.

## AI
| Method | Path | Permission |
|---|---|---|
| GET | /ai/provider-kinds | |
| GET/POST | /orgs/:orgId/ai/providers | ai.use / ai.configure |
| PATCH | /orgs/:orgId/ai/providers/:id | ai.configure |
| POST | /orgs/:orgId/ai/providers/:id/test | ai.configure — calls the provider's model list |
| POST | /orgs/:orgId/ai/complete `{ prompt, system?, workspaceId?, useCompanyContext?, providerId?, maxTokens? }` | ai.use |
| GET | /orgs/:orgId/ai/usage?days | ai.use |

## Platform (platform administrator)
| Method | Path |
|---|---|
| GET | /platform/settings |
| PUT | /platform/oauth-apps/:provider `{ clientId, clientSecret }` |
| POST | /platform/oauth-apps/:provider/clear |
| POST | /platform/autopilot `{ stopped }` |

## System
`GET /health` (no auth) · `GET /system/status` (signed in)
