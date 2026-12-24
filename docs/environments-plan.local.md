# Local → preview (beta) → production, with one Supabase project

> **Status: not started.** Saved 2026-12-24 for later. Start only when the owner asks, and first check what changed since then.

## Context

The app is live and two developers work on it. Goal: new features reach **real students who are beta users** first, then everyone, with one clear path for code and database changes.

Decided with the owner:
- **One Supabase project** (`hdlpsibzjvuhreciystt`), shared tables. A beta student signs in with their normal account and sees their own tasks in both versions.
- **One preview link that never changes**, fed by a permanent `preview` branch. Proposed: `https://cheesefork-plus-plus-preview.vercel.app`.
- Code merged to `master` goes live by itself. Database changes wait for the owner's click.

Default I chose: **anyone with the link can use the beta.** It holds nothing extra, since each student sees only their own data. An invite list can be added later.

| | Local | Preview (beta) | Production |
|---|---|---|---|
| Who | the two developers | beta students | all students |
| Accounts | their own, or fake for risky tests | **real** | real |
| Runs on | each computer | Vercel, fixed link, from `preview` | Vercel, from `master` |
| Database | live project | live project | live project |
| Works fully, including calendars | yes with the master key; without it, no connecting or refreshing | **yes** | yes |

**Accepted risk:** the beta needs the database's master key to sync calendars, so a serious beta bug could affect any student, not only beta users. Merging into `preview` is therefore treated like a release: checks and the other developer's review come first. The only place to try things before real students is your computers and GitHub's checks.

## Diagrams

| Part | Question it answers | Diagrams |
|---|---|---|
| **A. Overview** | How does it all fit together? | A1 |
| **B. Each tool** | What does each tool do? | B1 GitHub, B2 Vercel, B3 Supabase |
| **C. Each situation** | What do I do when...? | C1 new feature, C2 database change, C3 go live, C4 urgent fix, C5 undo |

Symbols, the same everywhere: `(you)` a person does it · `(auto)` happens by itself · `[STOP]` nothing continues until it is fixed.

### A. Overview

**A1. Three stages across three tools** (read down for one stage, across for one tool)

```text
              1. LOCAL               2. PREVIEW (BETA)        3. PRODUCTION
           +--------------------+   +--------------------+   +--------------------+
 WHO       | 2 developers       |   | beta students      |   | all students       |
           +--------------------+   +--------------------+   +--------------------+
 GITHUB    | feature branch     |==>| preview branch     |==>| master branch      |
           +--------------------+   +--------------------+   +--------------------+
 VERCEL    | not used           |   | one fixed link     |   | live site          |
           | (localhost:3000)   |   |                    |   |                    |
           +--------------------+   +--------------------+   +--------------------+
 ACCOUNTS  | own, or fake       |   | real               |   | real               |
           +---------+----------+   +---------+----------+   +---------+----------+
                     |                        |                        |
                     +------------------------+------------------------+
                                              v
 SUPABASE            +--------------------------------------------------+
                     |       ONE LIVE PROJECT, shared by all three      |
                     +--------------------------------------------------+

 ==>  a pull request: checks + the other developer's review + merge
```

### B. Each tool

**B1. GitHub: holds the code and runs the checks**

```text
 WHAT HAPPENS                        WHAT GITHUB DOES
 ---------------------------------   --------------------------------------------
 push to a feature branch            nothing

 pull request into preview           (auto) check:    lint, types, tests, build
                                     (auto) database: all changes on an empty DB
                                     (you)  the other developer reviews

 merge into preview                  (auto) new database change? if so:
                                     (you)  click approve --> applied to Supabase

 pull request into master            (auto) the same two checks
                                     (auto) are its database changes already live?
                                     (you)  the other developer reviews

 merge into master                   nothing more: Vercel takes over
```

**B2. Vercel: turns a branch into a website**

```text
 BRANCH            WEBSITE                                     SETTINGS IT USES
 ---------------   -----------------------------------------   ----------------
 feature branch    none                                        -
 preview   ------> cheesefork-plus-plus-preview.vercel.app     Preview
 master    ------> cheesefork-plus-plus.vercel.app             Production

 Both addresses never change. Each merge replaces what they show. (auto)
```

**B3. Supabase: holds the data**

```text
 +------------------------- ONE LIVE PROJECT --------------------------+
 |                                                                     |
 |  STRUCTURE              tables, access rules, functions             |
 |  changes only through   files in supabase/migrations + your click   |
 |                                                                     |
 |  SHARED DATA            course catalog, app settings                |
 |                                                                     |
 |  PERSONAL DATA          each account sees only its own              |
 |    real students        same tasks in the beta and on the live site |
 |    developers           their own accounts, plus fake ones for tests|
 |                                                                     |
 |  SCHEDULE               every 5 min --> asks the LIVE SITE to sync  |
 |                         calendars, for beta students too (Phase 4)  |
 +---------------------------------------------------------------------+
```

### C. Each situation

**C1. A new feature** (needs a database change? do C2 first)

```text
 (you)  new branch from preview
          |
 (you)  build it on localhost: own account, or a fake one if it is risky
          |
 (you)  pull request into preview
          |
 (auto) checks ---- fail --> [STOP] fix, push again
          | pass
 (you)  review, merge
          |
 (auto) the beta link updates
          |
        beta students try it ---- problem --> start C1 again with a fix
          | good
        go to C3
```

**C2. A database change** (always merged before the code that needs it)

```text
 (you)  new file in supabase/migrations, only ADDING things
          |
 (you)  pull request into preview
          |
 (auto) CI runs every file on an empty database ---- fail --> [STOP] fix it
          | pass
 (you)  review, merge
          |
 (you)  approve in GitHub? ---- reject --> [STOP] database unchanged
          | approve
 (auto) Supabase updated. Both sites keep running their current code.
          |
        go to C1 for the code that uses it
```

**C3. Going live for everyone**

```text
 (you)  pull request: preview into master
          |
 (auto) checks ---- fail --> [STOP] fix through C1
          | pass
 (auto) are all its database changes live? ---- no --> [STOP] finish C2
          | yes
 (you)  review, merge with a merge commit
          |
 (auto) the live site updates
```

**C4. An urgent fix on the live site**

```text
        does it need a database change? ---- yes --> C2, then C1, then C3
          | no
 (you)  new branch from master
          |
 (you)  pull request into master --> checks, review, merge
          |
 (auto) the live site updates
          |
 (you)  merge master back into preview, so the beta has the fix too
```

**C5. Undoing something bad**

```text
        what broke?
          |
          +-- code, beta or live --> (you) Vercel: roll back to the last good version
          |                          (you) then fix it through C1 or C4
          |
          +-- database ------------> (you) new file that undoes it --> C2
                                     data lost? restore from the manual dump
```

## What I found (fix as part of this)

1. Preview already has the database keys but no `NEXT_PUBLIC_APP_URL`, which the server requires. A Vercel login wall would also block beta students.
2. **The Chrome extension only answers addresses built into it.** Its store build lists only the live site, so it wouldn't work on the beta link.
3. All 27 migrations exist in git and in the live history in the same order, but under different version numbers. An automatic push would stop or run them again.
4. Automatic syncing looks off in production: `cfpp_app_url` and `cfpp_cron_secret` are missing from Vault, so the scheduled jobs do nothing.
5. The GitHub rule meant for `master` covers every branch, so it can block the other developer's feature branches. It doesn't require CI to pass.

## Phase 1: Repo changes (one pull request)

- **Migrations:** `git mv` the 27 files to the live version numbers (no database write) and update references to the old names. Some differ in fingerprint from the live text, so compare those first. Stop and report if any real SQL differs.
- **`server/env.ts`:** on Vercel, take `APP_ENV` from `VERCEL_ENV`, with unit tests. Preview must behave like production: secure cookies, no dev login, no fixture feeds.
- **Beta label:** a small "Beta" badge with links to the feedback page and the live site, in Hebrew and English. Shown only when `APP_ENV` is `preview`.
- **`ci.yml`:** add a `database` job: empty Supabase database on GitHub's runner, all migrations, a small `supabase/seed.sql` (one semester, fake courses), then `supabase/tests/rls.sql`. Fail on any `pass = false`.
- **`database.yml`:** on push to `preview` that changes `supabase/migrations/**`: list the files in the summary, wait for approval in the `production-db` environment, dry run, `supabase db push`. Never seeds. One run at a time.
- **Check on pull requests into `master`:** every migration file must be identical to one in the last successful `database.yml` run.
- **`vercel.json`:** Vercel builds only `preview` and `master`.
- **Extension docs** (`docs/extension-publishing.md`): build the store version with both addresses in `WXT_CFPP_ORIGINS`.
- **Legal pages:** check that both languages also cover the beta address and early features, and update them if not.
- **`.mcp.json`:** make the Supabase connection read-only, so changes go through GitHub.
- **Docs:** new `docs/environments.md` with these diagrams in the same A/B/C order, drawn as Mermaid charts; update README, CLAUDE.md, `.env.example`.

- **`server/http/idempotency.ts`:** skip it when there is no master key, using `hasAdminKey()` as `rate-limit.ts` does. Otherwise saving can fail on a computer without the key.

## Phase 2: Settings (exact steps given; secrets typed only into dashboards)

1. **GitHub:** create the `production-db` environment, limited to `preview`, with you as reviewer, holding `PROD_DB_URL` (session pooler address). Limit the branch rule to `master` and `preview`, and require the checks.
2. **Vercel Preview values:** keep the Supabase keys, add the fixed `NEXT_PUBLIC_APP_URL` and the extension ID, and remove `CRON_SECRET` (only production runs scheduled syncing).
3. **Vercel link:** attach the fixed link to the `preview` branch. Delete old preview deployments, then turn off **Vercel Authentication** so beta students can open it.
4. **Supabase:** allow sign-in redirects to the beta link and `http://localhost:3000`, so Google sign-in returns to the right place.
   - The other developer gets the publishable key and the fake users' password, not the master key. Give them the master key only if they work on syncing.
5. **Extension:** upload the build with both addresses **before** submitting to the Chrome Web Store.

Usage counts stay off in the beta for now. Claude keeps connecting through the live site, and sees the same data.

## Phase 3: Switch over

1. Create `preview` from `master`, and finish Phase 2.
2. Merge the Phase 1 pull request into `preview`. Before you click approve, I compare file names with the live history (read-only). They must match exactly, so the push applies nothing.
3. Check the beta link, merge `preview` into `master`, then share the link with beta students.

## Phase 4: Turn on production syncing (separate approval)

Set a new `CRON_SECRET` in Vercel Production, republish, then add the two missing Vault secrets. Because the database is shared, this also keeps beta students' calendars fresh. Also check that the Supabase Site URL isn't still localhost.

## Working rules

- On localhost, developers may use their own student accounts. Changes there are real and show on the live site. Use a fake account to test deleting, bulk changes, onboarding or account removal.
- Database changes only **add**. Remove or rename in a later release, after production stops using the old part.
- New code must save data the live version can still read, because students switch between the two.
- Merge a database change first, and the code that needs it after your click. Otherwise the beta breaks while it waits.
- Before approving a change that tightens rules or rewrites rows, count the affected real rows with a read-only query, and take a manual dump.
- Everything on `preview` goes live together. Merge `preview` into `master` with a merge commit, not squash.
- An urgent fix that needs a database change goes through `preview`.
- Never run `npm run cron:local`, open a feedback question as a test, or reset this database: all reach real students. Keep `john` and the Chrome Web Store reviewer.

## Verification

- Lint, typecheck, unit tests, `check:*` scripts and build.
- Beta link in a private window: no Vercel login. Sign in by email and with Google, create and complete a task, and see it on the live site too.
- On localhost, sign in with a real developer account through Google. On a computer without the master key, creating a task works and connecting a calendar shows a clean message.
- The extension connects a calendar from the beta link.
- The badge shows in the beta and not on the live site. The cron address returns 404 in the beta.
- Merge a second change: the same link shows it. A feature branch push creates no Vercel site.
- A deliberately broken migration on a throwaway branch fails the `database` job, and a pull request into `master` with an unapplied migration is blocked.
- Code-only merge into `master` goes live without a click, and `/api/health` answers.
