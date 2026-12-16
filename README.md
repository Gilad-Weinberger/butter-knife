# Cheesefork++

A Hebrew-first calendar and assignment hub for Technion students: Moodle deadlines, CheeseFork lessons and exams, and your own study plan in one place. Not affiliated with the Technion.

Product spec: [docs/PRD.md](docs/PRD.md) · Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Getting started

Requirements: Node 24. There is no local database: development uses the shared Supabase project with tagged dev data.

```bash
npm install
cp .env.example .env.local   # then fill in the values (ask the project owner for keys)
npm run dev                  # http://localhost:3000
```

Sign in without Google: http://localhost:3000/api/auth/dev-login?as=noa (needs `ALLOW_DEV_LOGIN=1` and the dev users from `npx tsx scripts/seed-dev-users.mts`).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` | ESLint, including the architecture boundaries |
| `npm run typecheck` | Route types + `tsc` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright; builds must exist) |
| `npm run check:i18n` / `check:contrast` / `check:env` / `check:bundle` | CI checks |

## Your first change

1. Put types shared by the API and the UI in `shared/contracts/`, pure logic in `shared/domain/` with a test in `tests/unit/`.
2. Server logic goes in `server/services/*.service.ts`, taking the user's `Session`.
3. Expose it with a Route Handler in `app/api/v1/...` wrapped in `route({ body, query, rateLimit }, handler)`.
4. Call it from the UI through `lib/api-client` (TanStack Query).
5. Every user-visible string goes in both `messages/he.json` and `messages/en.json`. Use logical CSS (`ms-`, `pe-`, `text-start`), never `ml-` or `text-right`.
6. Database changes: a new file in `supabase/migrations/`. Every table needs RLS and explicit grants.

Run `npm run lint && npm run typecheck && npm test` before opening a PR.
