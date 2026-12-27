# Deploying TransitIQ for free (Phase 12, D-041)

| Part | Host (free plan) | What runs there |
|---|---|---|
| Database | **Neon** (0.5 GB) | published gold tables, the model files (`ml`), riders' private data (`app`), API keys and logs (`api`) |
| API | **Render** web service (512 MB, 0.1 CPU, sleeps after 15 idle minutes) | FastAPI from `api/Dockerfile`, set up by `render.yaml` |
| Web app | **Vercel** Hobby | Next.js from `web/` |
| Schedules | **GitHub Actions** (unlimited minutes on a public repository) | nightly timetable build, Commute Guard every 15 minutes, weekly email, demo reset, weekly API redeploy, nightly Playwright run |
| Data pipeline | **your laptop** (Docker + Airflow), unchanged | ingest, silver, dbt gold, model training; publishes gold and the model to Neon |

Everything below is done in web consoles and PowerShell; no value in this guide is ever committed. Keep a scratch note of the values you create (passwords, URLs) in a password manager, not in the repository.

## 1. Neon (database)

1. Sign up at https://neon.tech with GitHub. Create a project `transitiq`, Postgres 17, region **AWS US East 2 (Ohio)**.
2. Dashboard > **Connect**: copy two connection strings for the default `neondb_owner` role:
   - **direct** (host without `-pooler`) -> for the API and your laptop,
   - **pooled** (host with `-pooler`) -> for Vercel.
3. On the laptop, put the direct one in `.env` as `NEON_DATABASE_URL=...` and publish gold and the model:

   ```powershell
   docker compose run --rm pipelines transitiq-gold publish --target neon
   ```

   You should see `[OK  ] neon  gold....` lines and `ml.model_files  10 files`. The daily Airflow DAG does this every morning from now on.
4. Create the read-only role for Ask TransitIQ **on Neon** (it prints the URL for Render):

   ```powershell
   docker compose run --rm -e TRANSITIQ_API_DATABASE_URL="<neon direct url>" api python -m transitiq_api.cli ask-role
   ```

5. Create the API key the web app will use (printed once):

   ```powershell
   docker compose run --rm -e TRANSITIQ_API_DATABASE_URL="<neon direct url>" api python -m transitiq_api.cli create-key --name vercel --rpm 600
   ```

## 2. The timetable release (GitHub)

The API on Render downloads a pre-built timetable instead of building it (building needs ~900 MB). In GitHub: **Actions > Timetable > Run workflow**. After ~5 minutes the release **timetable-latest** holds `timetable.tar.gz`; it is rebuilt every night.

## 3. Render (API)

1. Sign up at https://render.com with GitHub. **New > Blueprint**, pick `Jinam-Shah/transitiq`; Render reads `render.yaml` and asks for these values:

   | Variable | Value |
   |---|---|
   | `TRANSITIQ_API_DATABASE_URL` | Neon **direct** URL (owner role) |
   | `TRANSITIQ_ASK_DATABASE_URL` | the URL printed by `ask-role` in step 1.4 |
   | `GEMINI_API_KEY` | your Gemini key |
   | `MBTA_API_KEY` | your MBTA key |
   | `TRANSITIQ_GUARD_TOKEN` | a new secret: `python -c "import secrets; print(secrets.token_urlsafe(32))"` |
   | `TRANSITIQ_VAPID_PRIVATE_KEY` | from `.env` (or new keys from `vapid-keys`; the public half goes to Vercel) |
   | `TRANSITIQ_SMTP_USER`, `TRANSITIQ_SMTP_PASSWORD` | Gmail address and app password |
   | `TRANSITIQ_WEB_URL`, `TRANSITIQ_API_CORS_ORIGINS` | `https://<your-app>.vercel.app` (put a placeholder now, fix after step 4) |

2. Apply. The first deploy takes ~10 minutes. Check `https://transitiq-api.onrender.com/health` (your service name may differ) and `.../v1/ask/status`.
3. Service > **Settings > Deploy Hook**: copy the URL (a secret) for step 5.

## 4. Vercel (web app)

1. Create a **GitHub OAuth app** for production (GitHub > Settings > Developer settings > OAuth Apps > New): homepage `https://<your-app>.vercel.app`, callback `https://<your-app>.vercel.app/api/auth/callback/github`. (Pick the Vercel project name first so you know the URL.)
2. Sign up at https://vercel.com with GitHub. **Add New > Project**, import `Jinam-Shah/transitiq`, **Root Directory `web`**, framework Next.js. Environment variables:

   | Variable | Value |
   |---|---|
   | `TRANSITIQ_API_URL` | `https://transitiq-api.onrender.com` |
   | `TRANSITIQ_API_KEY` | the key from step 1.5 |
   | `TRANSITIQ_WEB_DATABASE_URL` | Neon **pooled** URL |
   | `NEXTAUTH_URL` | `https://<your-app>.vercel.app` |
   | `NEXTAUTH_SECRET` | a new secret (as above) |
   | `GITHUB_ID`, `GITHUB_SECRET` | from the OAuth app |
   | `DEMO_LOGIN_PASSWORD` | a demo password, e.g. `transit-demo` (it is shown on the sign-in page) |
   | `DEMO_LOGIN_PUBLIC` | `1` |
   | `TRANSITIQ_VAPID_PUBLIC_KEY` | the public half of the VAPID keys |
   | `TRANSITIQ_GUARD_TOKEN` | the same token as on Render |
   | `TRANSITIQ_BEST_TIME` | `on-request` (the best-time search is slow on the free API) |

3. Deploy, then go back to Render and set `TRANSITIQ_WEB_URL` and `TRANSITIQ_API_CORS_ORIGINS` to the real URL.

## 5. GitHub settings

Repository > **Settings > Secrets and variables > Actions**:

- Variables: `TRANSITIQ_API_URL` = the Render URL, `E2E_BASE_URL` = the Vercel URL.
- Secrets: `TRANSITIQ_GUARD_TOKEN`, `RENDER_DEPLOY_HOOK`, `DEMO_DATABASE_URL` (Neon direct URL), `E2E_DEMO_PASSWORD` (the demo password).

**Settings > Code security**: turn on Dependabot alerts, secret scanning and push protection (free for public repositories).

Then **Actions > Schedules > Run workflow** with `guard`, and **Actions > E2E > Run workflow**; both should pass.

## 6. On the laptop

In Airflow, **pause** `transitiq_commute_guard` and `transitiq_weekly_digest` (GitHub Actions runs them now; a double run would not send twice, but there is no need). Keep `transitiq_daily` and `transitiq_weekly_ml`: they refresh the data and the model in Neon.

## What to expect on the free plans

- After 15 minutes without traffic the API sleeps; the next request takes about a minute (the Guard schedule pings it every 15 minutes, so it is usually awake, but GitHub may run schedules late).
- With 0.1 CPU a trip search takes a few seconds and "arrive by" up to ~10 s; "When is it best to go?" runs only when asked.
- Data is as fresh as the laptop's last daily run; live arrivals and alerts always come straight from the MBTA.
