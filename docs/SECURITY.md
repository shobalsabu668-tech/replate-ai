# Security

REPLATE AI handles organization contact details, operational records (what a kitchen prepares and wastes) and cross-organization food handovers. This page describes the controls that protect them, the evidence that the controls work, and their known limits.

## Threat model (summary)

| Threat | Example | Primary controls |
| --- | --- | --- |
| Cross-organization data access (IDOR) | Business A requests `/app/donations/<B's id>` or calls an action with another org's listing id | RLS on every table; workflow functions re-check membership; UUID validation; 404 for anything not visible |
| Privilege escalation | User sets `is_platform_admin`, changes their org's `status` or `kind`, or joins a second organization | Column-level grants (never writable), guard triggers, `unique(user_id)` membership, admin flag set only by `npm run admin:grant` |
| Workflow tampering | Accepting an expired listing, double-accepting, confirming a handover for someone else, inflating impact | State machines in the database, row locks, unique indexes, `SECURITY DEFINER` functions as the only write path |
| Abuse / brute force | Password guessing, sign-up spam, expensive forecast or LLM calls | Database-backed rate limits per IP/user/org |
| Malicious uploads | Script disguised as an image, oversized files | Magic-byte sniffing, MIME allow-list, 5 MB limit, private bucket, signed short-lived URLs, `nosniff` |
| Secret leakage | API keys in client bundles or logs | Server-only modules (`server-only`), no `NEXT_PUBLIC_` secrets, redacting logger, `.env*` git-ignored |
| Open redirect / phishing | `/login?next=https://evil.example` | `safeRedirectPath()` resolves the target against a fixed origin and accepts only same-site paths |
| Clickjacking / XSS impact | Framing the app, injected scripts calling third parties | `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`, `connect-src 'self'`, React escaping, no `dangerouslySetInnerHTML` with user content |
| Unsafe AI behaviour | AI claiming food is safe; assistant leaking other orgs' data or running arbitrary SQL | AI never infers safety; suggestions are editable; the analyst can call only allow-listed read-only tools under the caller's RLS context |

## Authentication

- **Production:** Supabase Auth. Sessions are kept in HTTP-only cookies by `@supabase/ssr` and refreshed in `proxy.ts`. Each server request verifies the user with `supabase.auth.getClaims()`, which checks the JWT signature, rather than trusting the cookie contents. Email confirmation and password recovery use `/auth/confirm` (token-hash or PKCE code).
- **Development alternative:** the local adapter (bcrypt cost 11, HS256 JWT in an HTTP-only `SameSite=Lax` cookie, `Secure` when `APP_URL` is HTTPS). It is labelled in the UI, has no email delivery (reset links go to the server console), and **refuses to start in production** unless `LOCAL_AUTH_ALLOW_PRODUCTION=true` is set deliberately.
- Passwords: 10–128 characters, at least one letter and one number. Login errors do not reveal whether an email exists, and password-reset requests always return the same message.
- Signed-out users are redirected from `/app`, `/admin` and `/onboarding`. Every page and action still checks the session itself (`requireUser`, `actionUser`), so the proxy is not the only gate.

## Authorization

- **Roles.** A user belongs to at most one organization, which is either a **food business** or a **recipient organization** (`owner`, `manager` or `staff` within it). The organization kind is chosen at onboarding and cannot be changed by users.
- **Verification.** New organizations start `pending`. Unverified businesses cannot publish, and unverified recipients cannot see or accept listings. Status changes only through `api.admin_set_organization_status`, with a recorded history.
- **Administrators** are provisioned only from a trusted shell: `npm run admin:grant -- <email>` (or `SEED_ADMIN_*` when seeding). There is no secret admin route or sign-up flag. `/admin` checks `is_platform_admin` on every request, and every admin function re-checks it in SQL.
- **Database enforcement.** Each request runs as the `authenticated` role with the user's JWT claims (`withUser()`), so RLS applies exactly as it would through Supabase's Data API. [DATABASE.md](DATABASE.md#row-level-security-summary) has the policy matrix.
- **Column-level grants.** `status`, `kind`, `is_platform_admin`, `is_demo`, verification fields and all cross-organization tables are not writable by users at all.
- **Coordinates shared with other organizations** are rounded to about 1 km by the directory views. Distances in Match AI are labelled approximate.

## Input validation and output safety

- Every server action and route handler validates input with Zod (`lib/validation`). Identifiers must be UUIDs, enums are closed lists, quantities are bounded, and free text has length limits. The database repeats the critical checks with `CHECK` constraints and triggers.
- CSV imports are parsed on the server with row-level errors. File size and row counts are limited, and dates in the future are rejected.
- Images are checked by magic bytes, not by extension or the client-declared MIME type. At most 4 per listing.
- Server errors are mapped to safe messages. Stack traces and SQL errors are never shown to users.

## Rate limiting

A fixed-window counter in `private.rate_limits` (`private.rate_limit_hit`), shared by all server instances:

| Operation | Limit | Key |
| --- | --- | --- |
| Login | 10 / 15 min · 30 / 15 min · 100 / 15 min | IP + email · email (any IP) · IP (any email) |
| Sign-up (and organization creation) | 5 / hour | IP (user for organization creation) |
| Password reset | 5 / hour · 5 / hour | IP · email (over the limit looks like success, so accounts are not revealed) |
| AI Analyst | 30 / hour | user |
| Image or CSV upload | 60 / hour | user |
| Forecast run | 20 / hour | user |
| Photo classification | 30 / hour | user |
| Other mutations (offers, requests, etc.) | 300 / hour | user |

The client IP is the `X-Forwarded-For` entry `TRUSTED_PROXY_COUNT` positions from the right (default 1). Entries further left are client-supplied and ignored. Vercel replaces the header with a single entry, so the default is correct there. If the limiter's database call fails, authentication limits fail closed and other limits fail open.

## Secrets and configuration

- All secrets are server-side environment variables, and none are prefixed `NEXT_PUBLIC_`. Modules that use them import `server-only`, so the build fails if one reaches a client component.
- `npm run setup` generates **local-only** random secrets into git-ignored files. `.env.example` documents every variable without values.
- The Supabase secret key is used only server-side, for Storage signing and seeding. The ML service requires `X-API-Key`, compared in constant time. `/api/cron/maintenance` requires `Authorization: Bearer CRON_SECRET`, also compared in constant time.
- The logger redacts known sensitive keys (passwords, tokens, keys, cookies) and does not log request bodies.

## HTTP security headers

Set for every route in `next.config.ts`: `Content-Security-Policy` (`default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`), `Strict-Transport-Security` (production), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera and microphone off), `Cross-Origin-Opener-Policy: same-origin`. The `X-Powered-By` header is disabled.

## Audit logging

`audit_logs` records the actor, organization, counterparty, action, entity and old/new values for: organization changes and verification decisions, listing changes and status transitions, offers, acceptances, pickups, confirmations, cancellations, waste-log edits and deletions, issue reports and their resolution, and admin setting changes. Users can read their own organization's entries. Nobody can modify them through the application.

## AI safety

- **No safety claims.** The UI states that food safety remains the donating organization's responsibility. Classify AI never infers freshness or safety, allergen suggestions are labelled "possible", and publishing requires the business to confirm allergens and a handling attestation.
- **Analyst isolation.** The Claude API (when configured) sees only the results of the allow-listed tools, executed under the caller's RLS context. It cannot write data or run arbitrary queries.
- **Data minimisation.** No user email addresses or contact details are sent to the Claude API. Prompts contain aggregated operational figures for the caller's organization.
- **Honest metrics.** Model metrics are shown only from held-out evaluation, synthetic data is labelled wherever it appears, and estimates are never added to verified totals.

## Evidence

The integration suite runs against a real PostgreSQL 17 with all migrations applied. See [TESTING.md](TESTING.md). Security-relevant tests include:

- every public table has RLS enabled
- users cannot escalate to administrator or change their organization's status/kind
- one user cannot join a second organization
- business A cannot read business B's private records or modify B's listing (IDOR)
- the anonymous role cannot read operational tables
- administration functions are refused to non-administrators
- unverified organizations cannot publish or discover
- only one of two simultaneous acceptances succeeds
- ineligible recipients are rejected in the database even if the UI is bypassed
- donation transitions are enforced even for privileged connections
- open-redirect payloads (`//x`, `/\x`, `/\t/x`, absolute URLs) are rejected (unit)

The E2E suite also checks that a business is refused `/admin` and another organization's donation page.

## Known limitations

- The CSP allows `'unsafe-inline'` scripts because Next.js hydration needs them without per-request nonces. A nonce-based CSP would require dynamic rendering of the static marketing pages.
- Uploaded images are type-checked but not malware-scanned or re-encoded, and EXIF metadata is not stripped.
- There is no multi-factor authentication. Supabase Auth MFA could be enabled later.
- Rate limits are fixed-window, so short bursts at a window boundary are possible.
- The Supabase Auth and Storage adapters are implemented but have **not been exercised against a live Supabase project** in this environment, because no credentials were available. The local adapters and the database security model are fully tested.

## Reporting a vulnerability

Please open a private security advisory on the repository, or contact the maintainers privately, rather than filing a public issue.
