# Security review (Phase 12, 2026-12-27)

What TransitIQ protects, how, what was checked before going public, and what is left. Report a problem through a private GitHub security advisory on this repository, not a public issue.

## What needs protecting

| Asset | Where | Protection |
|---|---|---|
| Riders' saved trips, Commute Guard settings, email addresses, push subscriptions, notification history (spec J) | Postgres schema `app` (Neon) | Read and written only by the web app's server code, always filtered by the signed-in user id; never served by the public API; never sent to Gemini; exportable and deletable by the rider |
| API keys | `api.api_keys` | Stored as SHA-256 hashes; shown once |
| Secrets (database URLs, Gemini, MBTA, Gmail app password, VAPID private key, NextAuth secret, guard token, OAuth secret) | Host environment variables (Render, Vercel, GitHub Actions secrets, local `.env`) | Never in Git (`.env` is ignored; `render.yaml` marks them `sync: false`); CI and Dependabot read none of them |
| Public reliability data | `gold` schema | Public by design; read-only to the Ask role |

## Controls, by threat

- **Someone else's data:** every `app` query has `WHERE user_id = $1` with the session's id; sign-in is NextAuth with JWT sessions (GitHub OAuth, or the shared demo account). Export and delete-all cover every private table (D-034, D-039).
- **Cross-site requests:** NextAuth's session cookie is `SameSite=Lax` (and `Secure` on HTTPS); Server Actions check the Origin; our own POST/DELETE route handlers (`/api/ask`, `/api/push`) refuse a foreign `Origin` (403).
- **Injected or misused SQL:** all hand-written SQL is parameterised (psycopg, node-postgres). Model-written SQL for Ask TransitIQ passes three walls: a `sqlglot` check (one SELECT over ten public tables), a dedicated read-only role with no rights outside `gold`, verified at start-up, and a READ ONLY transaction with a 5 s timeout and a 200-row cap (D-040).
- **Prompt injection:** the model sees only the question and the public schema, never user data; its output is shown as text (React escapes it) next to the rows and SQL it came from.
- **Internal endpoints:** `/internal/guard/*` are hidden from the docs and answer 404 unless `X-Guard-Token` matches (constant-time compare).
- **Abuse and cost:** per-IP and per-key rate limits on every `/v1` route; Ask has its own per-person and daily limits sized to Gemini's free tier. Behind Render the client address is the entry Render's proxy appended to `X-Forwarded-For`, not a value the client can choose (`TRANSITIQ_PROXY_HOPS`).
- **Browser hardening:** Content-Security-Policy (only our origin may run code; images also from OpenStreetMap; nothing may frame the site), `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, `Permissions-Policy` (location for our own pages only), HSTS, no `X-Powered-By` or server banner. The API sends `default-src 'none'` on its JSON.
- **Supply chain:** exact version pins (Python and npm lockfile), Dependabot weekly, CodeQL (`security-extended`) on every push, GitHub secret scanning and push protection on the repository.
- **Containers:** the API image runs as an unprivileged user and contains only the API's code and dependencies.
- **Demo account:** shared and public by design, so it cannot receive push or email (refused in the server actions and the push route, not only hidden), and its data is reset every night.

## Checks run for this review

| Check | Result |
|---|---|
| `pip-audit -r requirements-api.txt` | 2 advisories, neither reachable: **pyarrow 21** PYSEC-2026-113 (Arrow C++ IPC pre-buffering; the advisory says the Python bindings are not affected; the API reads only our own Parquet/IPC files); **LightGBM 4.7** CVE-2026-92786 (out-of-bounds write when computing SHAP contributions from a crafted model file; TransitIQ never computes SHAP, and model files come only from our own pipeline via a table only the owner role can write). No fixed LightGBM release yet; Dependabot will offer it. |
| `npm audit --omit=dev` (web) | 0 vulnerabilities |
| Search for `dangerouslySetInnerHTML`, `eval`, `new Function` in the web app | none |
| Secrets in Git history (`git grep` for key patterns, `.env` tracked?) | none found; `.env` ignored |
| Playwright `e2e/security.spec.ts` | headers present; cross-site POST refused; private routes need sign-in |
| API tests | Ask walls each tested with the others bypassed; guard endpoints 404 without the token; rate limits; proxy address handling |

## Known limits (accepted for a free hobby deployment)

- Rate limits live in the API's memory (one instance; D-032). The web app itself has no rate limit beyond Vercel's platform protections; the API key it uses has its own higher limit, and live data is cached so the MBTA's quota is safe.
- The CSP allows inline scripts, which Next.js needs without a nonce setup; no third-party script origin is allowed.
- Gemini receives the text of Ask questions under Google's API terms; the page says so.
- The laptop is part of the data pipeline; if it is compromised, so is the published data (not the riders' data, which never leaves Neon/Vercel/Render).
