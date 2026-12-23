# Cheesefork++

A Hebrew-first calendar and assignment hub for Technion students: Moodle deadlines, CheeseFork lessons and exams, and your own study plan in one place. Not affiliated with the Technion.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 and Supabase (Postgres and auth).

- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Try it with fake data](#try-it-with-fake-data)
- [Chrome extension (optional)](#chrome-extension-optional)
- [Commands](#commands)
- [Finding your way around](#finding-your-way-around)
- [Troubleshooting](#troubleshooting)

## Run it locally

You need [Git](https://git-scm.com), [Node.js 24](https://nodejs.org) (npm comes with it) and access to a Supabase project (step 2). You don't need Docker.

### 1. Get the code

```bash
git clone https://github.com/Gilad-Weinberger/cheesefork_plus_plus.git
cd cheesefork_plus_plus
npm install
```

### 2. Choose a database

The app needs a hosted Supabase project for its data and for sign-in.

| | A. Your own project | B. The shared project |
|---|---|---|
| Good for | Exploring and experimenting freely | Working on the app with the owner |
| You need | A free [Supabase](https://supabase.com) account | Keys sent privately by the project owner |
| Setup | Step 3 | Skip to step 4 |
| Watch out for | It starts empty | It holds other people's data |

If you're not sure, choose A.

### 3. Set up your own Supabase project (option A only)

1. Create a project in the [Supabase dashboard](https://supabase.com/dashboard). Save the database password, and note the **project ref**: the 20-letter ID in the project's URL.
2. Create the tables. When asked, enter the database password:

   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push --remote
   ```

   Check that the ref is your own project's before you confirm the push.
3. In the dashboard's email sign-in settings (under Authentication), turn off **Confirm email**. The app signs people in right after sign-up and has no confirmation step.

### 4. Create `.env.local`

```bash
cp .env.example .env.local
```

Fill it in using [Environment variables](#environment-variables) below.

### 5. Start the app

```bash
npm run dev
```

Open http://localhost:3000. The interface starts in Hebrew.

### 6. Load the course catalog (option A only)

A new database has no semesters or courses. With the app running, open a second terminal and run this, using the `CRON_SECRET` from your `.env.local`:

```bash
curl -X POST "http://localhost:3000/api/cron/maintenance?task=catalog" -H "Authorization: Bearer <your CRON_SECRET>"
```

In Windows PowerShell, type `curl.exe` instead of `curl`. The command downloads public Technion course data, and prints the semesters and the number of courses it imported.

### 7. Sign in

Go to http://localhost:3000/login and create an account with an email and password. Onboarding starts automatically.

**Continue with Google** works only if the Google provider is configured in the Supabase project, so use email and password on your own project.

## Environment variables

All settings live in `.env.local`, in the repo's root folder. Git ignores that file. **Never commit it, and never paste its values into an issue, a chat or a screenshot.** Restart `npm run dev` after changing it.

### Required

| Variable | What to put there |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000`. It must match the address in your browser, or requests are blocked. |
| `APP_ENV` | `development` |
| `SUPABASE_URL` | Your project's API URL: `https://<your-project-ref>.supabase.co`. **`.env.example` has the shared project's URL here, so replace it for option A.** |
| `SUPABASE_PUBLISHABLE_KEY` | The publishable key, from the API keys page in the Supabase project settings |
| `SUPABASE_SECRET_KEY` | A secret key, from the same page. The server starts without it, but connecting calendars, syncing and importing the catalog don't work. |
| `CRON_SECRET` | A random string of at least 32 characters that you make up. It protects the sync and catalog endpoints. |

To generate a random string:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

For option B, ask the owner for the two Supabase keys. You still generate your own `CRON_SECRET`.

> **The secret key bypasses all of the database's access rules.** Anyone who has it can read and change every user's data. Keep it in `.env.local` only, and never give it a name that starts with `NEXT_PUBLIC_`: those variables are sent to the browser.

### Optional

| Variable | What it does |
|---|---|
| `ALLOW_DEV_LOGIN` | `1` turns on one-click sign-in as a fake user (below). Leave it at `0` otherwise. |
| `DEV_LOGIN_PASSWORD` | The fake users' password, at least 16 characters. Make one up for option A; ask the owner for option B. |
| `NEXT_PUBLIC_CFPP_EXTENSION_ID` | ID of a published Chrome extension. Leave it empty: the local build is always recognized. |
| `NEXT_PUBLIC_CFPP_EXTENSION_STORE_URL` | The extension's Chrome Web Store page. Leave it empty. |

Leave everything else in `.env.example` as it is (Google, email, push notifications, Sentry, PostHog). You don't need it to run the app.

## Try it with fake data

You don't need a Technion account to see a full calendar. The repo includes a server that plays Moodle and CheeseFork with made-up courses.

1. With `npm run dev` running, start the fake server in a second terminal:

   ```bash
   npm run fixtures
   ```

2. In onboarding, or later in Settings, connect these calendar links:
   - Moodle: `http://localhost:4010/moodle-noa.ics?userid=1&authtoken=dev`
   - CheeseFork: `http://localhost:4010/cheesefork.ics`

**Automatic syncing (option A only).** `npm run cron:local` looks for calendars due for a refresh every 30 seconds. Don't run it on the shared project: it would process other users' calendars too.

**Fake users.** To skip sign-up, set `ALLOW_DEV_LOGIN=1` and `DEV_LOGIN_PASSWORD`, then restart the app. On your own project, create the users once:

```bash
npx tsx scripts/seed-dev-users.mts
```

Then open http://localhost:3000/api/auth/dev-login?as=noa (or `amit`, `john`, `admin`). On the shared project these users already exist. Don't run the script there: it resets their passwords for everyone.

## Chrome extension (optional)

The companion extension connects CheeseFork, Moodle, WeBWorK and GR++ without copying links by hand. The app works without it, except for WeBWorK, which needs it. Gradescope is built but switched off (`shared/gradescope-switch.ts`).

1. Build it:

   ```bash
   npm run ext:install
   npm run ext:build:dev
   ```

2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose `extension/.output/chrome-mv3-dev`.

How it works: [docs/adr/0004-companion-extension.md](docs/adr/0004-companion-extension.md).

## Claude connection (optional)

Students can connect Claude to their account from Settings → Plugins → Claude. Setup, tools and limits: [docs/mcp.md](docs/mcp.md).

What we count about usage, and how to turn it on: [docs/analytics.md](docs/analytics.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build`, then `npm start` | Build for production, then serve the build |
| `npm run lint` | ESLint, including the architecture boundaries |
| `npm run typecheck` | Route types and `tsc` |
| `npm test` | Unit tests (Vitest); no database needed |
| `npm run test:e2e` | Browser tests (Playwright). Run `npx playwright install chromium` once, and `npm run build` first. |
| `npm run check:i18n`, `check:contrast`, `check:env`, `check:bundle` | The other CI checks (`check:bundle` needs a build) |
| `npm run fixtures` | Fake Moodle and CheeseFork server on port 4010 |
| `npm run cron:local` | Local sync loop (your own database only) |
| `npm run docs:api` | Regenerate [docs/API.md](docs/API.md) |
| `npm run ext:test` | The extension's tests |

## Finding your way around

The browser never talks to Supabase directly. Every request goes from the UI to `/api/v1`, then to `server/`, then to Supabase.

| Folder | What's in it |
|---|---|
| `app/` | Pages, and the API routes in `app/api/` |
| `components/` | UI components |
| `lib/` | Browser-side code: API client, translations setup, extension bridge |
| `server/` | Server-only code: auth, database access, services, calendar ingestion |
| `shared/` | Types and pure logic used by both the UI and the server |
| `messages/` | Hebrew and English text |
| `supabase/migrations/` | The database schema |
| `extension/` | The Chrome extension, a separate package |
| `dev/fixture-server/` | The fake Moodle and CheeseFork server |
| `tests/` | Unit and browser tests |

More detail: [product spec](docs/PRD.md), [architecture](docs/ARCHITECTURE.md), [API reference](docs/API.md), [how calendar syncing works](docs/ingestion.md).

### Your first change

1. Put types shared by the API and the UI in `shared/contracts/`, pure logic in `shared/domain/` with a test in `tests/unit/`.
2. Server logic goes in `server/services/*.service.ts`, taking the user's `Session`.
3. Expose it with a Route Handler in `app/api/v1/...` wrapped in `route({ body, query, rateLimit }, handler)`.
4. Call it from the UI through `lib/api-client` (TanStack Query).
5. Every user-visible string goes in both `messages/he.json` and `messages/en.json`. Use logical CSS (`ms-`, `pe-`, `text-start`), never `ml-` or `text-right`.
6. Database changes: a new file in `supabase/migrations/`. Every table needs RLS and explicit grants. Never apply one to the shared project without the owner's approval.

Run `npm run lint && npm run typecheck && npm test` before opening a PR.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Invalid server environment: …` | The error names the variables that are missing or too short. Fix them in `.env.local` and restart. |
| `Server is missing SUPABASE_SECRET_KEY` | Add the key to `.env.local` and restart. |
| `Cross-origin request blocked` | Open the app at exactly the address in `NEXT_PUBLIC_APP_URL` (`localhost`, not `127.0.0.1`, and the same port). |
| Sign-up says the account couldn't be created | The email may already be registered. On your own project, also check that **Confirm email** is off. |
| No semesters or courses | Run step 6. |
| The catalog command returns "not found" | The secret in the command doesn't match `CRON_SECRET`, or the app wasn't restarted after you set it. |
| Dev login returns "not found" | Set `ALLOW_DEV_LOGIN=1` and `DEV_LOGIN_PASSWORD`, restart, and use `npm run dev` (it's off in production builds). |
| Port 3000 is taken | Run `npm run dev -- -p 3100` and set `NEXT_PUBLIC_APP_URL=http://localhost:3100`. |
| `next build` fails with `EPERM` on Windows | Delete the `.next` folder and rebuild. Cloning outside OneDrive avoids this. |

## Contributing

Pull requests are welcome. A change goes into the site only after Gilad Weinberger or Tal Moffie approves it. By sending one, you agree to publish your change under the MIT licence.

If your change affects what data is collected, where it goes or how long it is kept, update `content/legal/` (Hebrew **and** English) in the same pull request, along with `LEGAL_UPDATED` in `shared/legal.ts`.

## Licence

The code is under the [MIT licence](LICENSE). The licence doesn't cover the Cheesefork++ name, the hosted site, its data or course material. Course data comes from [CheeseFork](https://cheesefork.cf), a separate project. Cheesefork++ isn't a Technion service.
