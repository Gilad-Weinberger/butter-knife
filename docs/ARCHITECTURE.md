# Architecture

Butterknife is one Next.js app (App Router, Cache Components) in front of one Supabase project. The browser only talks to our own `/api/*` routes; only the server talks to Supabase.

```
browser ──fetch /api/v1 (cookies, X-BK)──▶ Route Handlers ──supabase-js──▶ Postgres (RLS) / Auth / Vault
   ▲                                             │
   └──── static pages (prerendered per locale) ──┘        pg_cron (S13) ──▶ /api/cron/*  ──▶ Moodle / CheeseFork ICS
```

## Folders

| Path | What lives there | May import |
|---|---|---|
| `app/[locale]/**` | Pages and layouts. `[locale]` is internal: `proxy.ts` rewrites `/x` → `/he/x` from the `NEXT_LOCALE` cookie, so URLs never show it. | `components`, `lib`, `shared` |
| `app/api/**` | Route Handlers. Every one is wrapped in `route()`. | `server`, `shared` |
| `components/**` | Client and server UI. | `lib`, `shared` |
| `lib/**` | Browser-safe code: API client, i18n config, theme script. | `shared` |
| `server/**` | Everything that touches secrets or Supabase. Starts with `import "server-only"`. | `shared` |
| `shared/**` | Pure TypeScript used on both sides: Zod contracts (`shared/contracts`) and domain rules (`shared/domain`). | nothing app-specific |
| `supabase/migrations` | The schema, applied in order. Never edited after being applied; add a new migration instead. | |

ESLint enforces these boundaries (`eslint.config.mjs`), including where the service-role client `server/db/admin.ts` may be used.

## A request, end to end

`route()` in `server/http/route.ts` does, in order:

1. request id (from `proxy.ts` or new) and a redacting logger
2. CSRF for mutations: `X-BK: 1` plus `Origin` equal to the app origin (or `Sec-Fetch-Site: same-origin`)
3. size limit (256 KB default) and content type
4. session from the HttpOnly cookies `bk_at` / `bk_rt`; the access token is verified with `getClaims()` and refreshed within 5 minutes of expiry
5. optional role check and rate limit (`rate_limit_hit` in Postgres, per user and per IP)
6. optional `Idempotency-Key` replay
7. Zod validation of body and query → handler → `{ data, meta }` or `{ error, meta }`

Handlers query Supabase with `session.db`, a client that carries the user's token, so Postgres row-level security applies on top of the API's own checks. "Not yours" and "doesn't exist" both return 404.

## Auth

- Google: `/api/auth/login` starts PKCE (the verifier is kept in an HttpOnly cookie), `/api/auth/callback` exchanges the code.
- Email + password: `/api/auth/signup` and `/api/auth/password-login` (email confirmation is off in Supabase).
- Dev: `/api/auth/dev-login?as=noa|amit|john|admin`, only when `NODE_ENV=development` and `ALLOW_DEV_LOGIN=1`.
- New users (no `profiles.onboarded_at`) are sent to `/app/onboarding/language`.

- Connected apps (Claude): `/api/mcp` takes an OAuth app token in the `Authorization` header instead of cookies (`route({ bearer: true })`). App tokens carry `client_id` and are refused everywhere else. See `docs/mcp.md` and ADR-0005.
- Usage counts: `server/observability/analytics.ts` sends them to PostHog after the response. The browser never contacts PostHog. See `docs/analytics.md` and ADR-0006.

Supabase tokens never reach JavaScript; there is no `NEXT_PUBLIC_SUPABASE_*`.

## Data model

See `docs/PRD.md` §11 and the migrations. The key ideas:

- `assignments` are shared per course. Each user's view adds `user_assignment_overrides` (extensions) and `assignment_states` (status, progress, notes).
- `feed_observations` records what each user's feed reported. The course-wide due date moves only when ≥ 2 healthy feeds agree (`private.recompute_canonical`), so one student's extension can't move everyone's deadline.
- Feed URLs live only in Supabase Vault. Moodle keys are also locked with a secret only our server has (docs/adr/0008). `feeds` holds a pointer and a masked label; users can read their rows but create and delete them only through service-role functions.

## Security headers

`next.config.ts` sets HSTS, nosniff, frame denial and a CSP. A nonce CSP would make every page dynamic, so scripts are allowed as `'self' 'unsafe-inline'` (Next's inline RSC payload needs it; `tests/e2e/csp.spec.ts` checks there are no violations). `connect-src 'self'` keeps the browser from talking to anything but our API.
