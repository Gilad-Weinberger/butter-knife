# Cheesefork++: Product Requirements Document

> **The Technion student's main calendar and assignment hub.**
> Everything due, everything scheduled, everything known. One Hebrew-first calendar.

| | |
|---|---|
| **Status** | Draft v1.0, for review |
| **Last updated** | 2026-12-15 |
| **Owner** | Product / founding engineer |
| **Stack** | Next.js 16 (App Router) on Vercel · Supabase (Postgres, Auth, Vault, Realtime, Edge Functions, pg_cron) · Tailwind CSS v4 |
| **Working name** | "Cheesefork++" (see [Open questions §18](#18-open-questions): the final name and brand are still undecided) |

---

## Table of contents

0. [Executive summary and confirmed decisions](#0-executive-summary-and-confirmed-decisions)
1. [Overview: problem, vision, goals, non-goals](#1-overview)
2. [Personas, jobs-to-be-done and user stories](#2-personas-jobs-to-be-done-and-user-stories)
3. [Prior art: CheeseFork and Technion++, and what we improve](#3-prior-art-and-what-we-improve)
4. [Design principles](#4-design-principles)
5. [UX specification](#5-ux-specification)
6. [UI specification and visual design system](#6-ui-specification-and-visual-design-system)
7. [Functional requirements](#7-functional-requirements)
8. [Community and academic-integrity system](#8-community-and-academic-integrity-system)
9. [Recommended additional features](#9-recommended-additional-features)
10. [Technical architecture](#10-technical-architecture)
11. [Data model](#11-data-model)
12. [Developer experience (DX)](#12-developer-experience-dx)
13. [Non-functional requirements](#13-non-functional-requirements)
14. [Analytics and instrumentation](#14-analytics-and-instrumentation)
15. [Success metrics](#15-success-metrics)
16. [Release plan](#16-release-plan)
17. [Risks and mitigations](#17-risks-and-mitigations)
18. [Open questions](#18-open-questions)
19. [Appendix](#19-appendix)

---

## 0. Executive summary and confirmed decisions

Technion students juggle up to five disconnected systems every week:
- **Moodle** for most courses (with a new host every academic year: `moodle24` → `moodle25` → `moodle26`);
- **GR++** (`grades.cs.technion.ac.il`) for CS courses;
- **WebWork** for math courses;
- **CheeseFork** for the class timetable;
- **Google Calendar** for the rest of their life.

None of these systems answers the three questions a student actually has:

1. **What's due, across every course?**
2. **When will I actually do it?**
3. **What do I need to know about it?** (How hard is it? How long does it take? Which question is ambiguous?)

**Cheesefork++** answers all three in one place:

- It **pulls in** the class schedule (CheeseFork ICS), personal calendars (Google two-way sync) and assignments (Moodle and GR++ ICS feeds now, WebWork through a companion extension later).
- A **sidebar in the style of CheeseFork** lists every open assignment with its **status** and **progress**. Students **drag** an assignment onto the calendar to reserve working time, and the block also appears in Google Calendar.
- **Assignments are shared per course**, the same way courses are shared in CheeseFork. Classmates rate difficulty, log hours, and post tips, pitfalls and clarifications. Full answers are never allowed. Every student and their homework partner track their own **status and progress**.

### 0.1 Confirmed product decisions

| # | Topic | Decision |
|---|---|---|
| D1 | **Data ingestion** | **MVP:** the server polls ICS feeds: the student's **Moodle calendar export URL** (it carries a long-lived `authtoken`), the **GR++ calendar** (`/cal/{uid}/{password}`), and the **CheeseFork ICS URL**. **Phase 2:** an optional **companion browser extension** adds WebWork, full descriptions and submission state. We **never** store a Technion password. |
| D2 | **Authentication** | **Google sign-in** through Supabase Auth. Posting community content requires a one-time **OTP verification** of a `@campus.technion.ac.il` or `@technion.ac.il` email address. |
| D3 | **Calendar integration** | **Two-way Google Calendar sync.** The app reads the calendars the user selects and writes work blocks to a dedicated **"Cheesefork++"** secondary calendar. An **ICS subscription feed** covers Apple and Outlook users. |
| D4 | **Language** | **Hebrew and English** with full RTL support. **Hebrew is the default.** |
| D5 | **"Notion" scope** | A **sidebar like CheeseFork's** (courses → assignment cards showing status and progress). Each card opens an **assignment page** for deeper knowledge: notes, community, history. This is **not** a general-purpose workspace. |
| D6 | **Community attribution** | The author picks **anonymous or named for each post**. Identity is always stored on the server for moderation. |
| D7 | **Grades** | **Out of scope.** The product tracks assignments only. |
| D8 | **Partners** | **Supported.** Partners share status, progress and notes. Each partner keeps their own work blocks. |
| D9 | **Visual direction** | A **Cerca-inspired** design language: warm cream paper, ink-black type, butter-yellow accent, heavy display headlines, big rounded cards, pills, monoline doodles. We adopt Cerca's principles and palette but none of its brand assets (§4, §6). |

---

## 1. Overview

### 1.1 Problem

| Pain | Today | Consequence |
|---|---|---|
| **Fragmented deadlines** | Moodle, GR++, WebWork and course websites each have their own list, login and notification style. Moodle's host changes every year. | Students miss deadlines or find out late. "I didn't see it on Moodle" is a weekly WhatsApp message. |
| **Schedule and life in different places** | The class timetable lives in CheeseFork, personal life in Google Calendar, and deadlines in their own systems. | No single picture of the week, so planning is guesswork. |
| **No planning layer** | Deadlines tell you *when it's due*, never *when you'll do it*. | Work piles up on the last two nights. Weeks with 3–4 overlapping homework sets catch students by surprise. |
| **Scattered tribal knowledge** | "HW3 takes ~12h", "Q4 is ambiguous, see the forum", "start early, the tests are slow" lives in dozens of course WhatsApp groups. | Students underestimate work, and the same questions get asked hundreds of times. |
| **No shared progress** | Homework pairs coordinate status over chat. | Duplicated work and "did you submit?" anxiety. |
| **Existing tools are partial** | CheeseFork is excellent for building a schedule but has no assignments. Technion++ lists assignments but lives inside one browser, is device-local, and has no planning or community features. | Students stitch three tools together and still lack planning and knowledge. |

### 1.2 Vision

> **One calendar a Technion student opens every morning.** It already knows the student's classes, life and deadlines. It helps them turn deadlines into planned time, and it carries the collective knowledge of everyone else taking the same course.

### 1.3 Goals

| Goal | Measure (see §15) | Target (end of first full semester) |
|---|---|---|
| G1. Zero-entry assignment capture | % of a user's assignments that arrive automatically, not entered by hand | ≥ 90% |
| G2. Deadlines become plans | % of upcoming assignments with at least 1 planned work block (**north star**) | ≥ 50% for weekly active users |
| G3. Daily habit | Weekly active users ÷ monthly active users | ≥ 60% |
| G4. Collective knowledge | % of assignments (in courses with at least 20 users) that have k ≥ 5 ratings | ≥ 60% |
| G5. Trust and integrity | Insights hidden as "contains solution" | < 1% of insights |
| G6. Reliability | Feeds healthy (polled OK within their SLA) | ≥ 97% |

### 1.4 Non-goals (v1)

- **Grades, GPA, transcripts.** Explicitly out of scope (D7).
- **A general-purpose Notion clone.** No nested pages, arbitrary databases or wikis. Notes exist only *on assignments and custom tasks*.
- **Sharing solutions, code or full proofs.** These are prohibited by design (§8).
- **Replacing CheeseFork's schedule builder.** Students keep building their timetable in CheeseFork and we import it. A compatible builder may come much later (§9.12).
- **Course-staff tooling.** No staff dashboards in v1. A "staff-confirmed" flag on insights is a future idea.
- **A native mobile app.** We ship a responsive **PWA** instead.
- **Scraping that needs Technion credentials on our servers.** Never.

### 1.5 Target users

- **Primary:** Technion undergraduates in homework-heavy programs: Computer Science, Electrical and Computer Engineering, Mathematics, Data Science, and first-year engineering (calculus, linear algebra and physics service courses).
- **Secondary:** every other undergraduate who uses Moodle, and graduate students taking courses.
- **Launch beachhead:** first-year students and CS students. First-years are the most overwhelmed and the most connected in WhatsApp groups. CS students get GR++ value and do pair homework.

---

## 2. Personas, jobs-to-be-done and user stories

### 2.1 Personas

#### Noa, first-year Industrial Engineering and Management student
- **Context:** first semester. She takes 6 courses, 4 of them with weekly homework (Calculus 1M, Linear Algebra, Intro to CS, Physics 1M). She doesn't know Moodle well yet.
- **JTBD:** "When the week starts, I want to see everything I owe, so I don't get surprised."
- **Pains:** she checks 6 Moodle course pages by hand, and every course formats deadlines differently.
- **Aha moment:** the first sync fans out **14 open assignments**, sorted by due date, each with its course color. "Today's focus" already shows the 3 most urgent.

#### Amit, 3rd-year Computer Science student
- **Context:** 4 CS courses on GR++ and 1 on Moodle. He submits most homework with his partner Dana.
- **JTBD:** "When Dana and I split a homework, I want us both to see where it stands without texting."
- **Pains:** "did you submit?" messages, forgotten partner submissions, GR++ calendar passwords that expire.
- **Aha moment:** Dana moves HW2 to *Final touches* and Amit sees it live. After the GR++ submission goes through, the status becomes **Submitted** on its own.

#### Yael, student on reserve duty (miluim)
- **Context:** returns after 3 weeks of reserve duty to 9 overdue or near-due items across 5 courses.
- **JTBD:** "When I get back, I want a realistic catch-up plan and a list of which extensions to ask for."
- **Pains:** triage, and figuring out which courses granted extensions.
- **Aha moment:** **Miluim mode** asks for the absence range, lists affected assignments with an extension checklist, and **auto-plans** catch-up blocks in her free slots.

#### Daniel, the planner
- **Context:** he already time-blocks his life in Google Calendar on both phone and laptop.
- **JTBD:** "I want homework to land in my real calendar as blocks, not in yet another app."
- **Aha moment:** he drags a card onto Tuesday 16:00 and the block appears on his phone's Google Calendar within seconds.

#### Maya, the helper
- **Context:** strong student, active in course WhatsApp groups. She likes helping but is careful about academic integrity.
- **JTBD:** "I want to share what helped me without crossing the line into giving answers."
- **Aha moment:** a structured composer (Tip / Pitfall / Resource / Clarification / Errata) with an integrity checklist. Her "watch out for integer overflow in Q3" tip gets 40 upvotes.

### 2.2 User stories

Priority: **P0** (MVP must-have) · **P1** (needed for the full launch) · **P2** (later).

| ID | Epic | Story | Pri |
|---|---|---|---|
| US-01 | Onboarding | As a new student, I want to sign in with Google so that I don't create another password. | P0 |
| US-02 | Onboarding | As a new student, I want a guided way to connect Moodle so that my assignments appear without manual typing. | P0 |
| US-03 | Onboarding | As a new student, I want to paste my CheeseFork calendar link so that my classes appear on the calendar. | P0 |
| US-04 | Onboarding | As a CS student, I want to connect GR++ so that CS homework appears too. | P1 |
| US-05 | Onboarding | As a student, I want my courses detected automatically so that I don't pick them from a catalog. | P0 |
| US-06 | Calendar | As a student, I want my classes, Google events, deadlines and work blocks in one week view. | P0 |
| US-07 | Calendar | As a student, I want my Google Calendar overlaid so that I plan around real commitments. | P1 |
| US-08 | Sidebar | As a student, I want all open assignments grouped by course, each showing status and progress. | P0 |
| US-09 | Sidebar | As a student, I want a short "Today's focus" list so that I know where to start. | P1 |
| US-10 | Planning | As a student, I want to drag an assignment onto the calendar to reserve working time. | P0 |
| US-11 | Planning | As a student, I want my work blocks to appear in Google Calendar. | P1 |
| US-12 | Planning | As a student, I want to see planned hours against estimated hours so that I know whether I've planned enough. | P1 |
| US-13 | Assignment page | As a student, I want to open an assignment and see its details, source link and deadline history. | P0 |
| US-14 | Assignment page | As a student, I want private notes and a checklist on each assignment. | P0 |
| US-15 | Status | As a student, I want to set a status (Not started, Stuck, In progress, Final touches, Submitted). | P0 |
| US-16 | Status | As a student, I want to set a progress percentage. | P0 |
| US-17 | Status | As a CS student, I want GR++ submissions to mark the assignment Submitted automatically. | P1 |
| US-18 | Community | As a student, I want to see how hard an assignment is and how long it takes, according to classmates. | P1 |
| US-19 | Community | As a student, I want to post a tip anonymously or under my name. | P1 |
| US-20 | Community | As a student, I want to report a post that contains a solution. | P1 |
| US-21 | Partners | As a student, I want to invite a partner so that we share status, progress and notes. | P1 |
| US-22 | Notifications | As a student, I want to know when a new assignment opens or a deadline moves. | P1 |
| US-23 | Notifications | As a student, I want a reminder when something is due soon and I haven't started. | P1 |
| US-24 | Settings | As a student, I want to disconnect any feed and delete my data. | P0 |
| US-25 | Custom tasks | As a student, I want to add my own tasks (e.g. "study for quiz") that behave like assignments. | P0 |
| US-26 | Miluim | As a reservist, I want to mark an absence range and get a catch-up plan. | P2 |
| US-27 | Workload | As a student, I want to see which upcoming weeks are overloaded. | P2 |
| US-28 | Admin | As a moderator, I want a queue of reported posts so that I can act quickly. | P1 |

---

## 3. Prior art and what we improve

We studied the two tools Technion students already rely on. The facts below come from their public repositories and privacy policies, read December 2026.

### 3.1 CheeseFork (`github.com/michael-maltsev/cheese-fork`)

**What it is:** the de-facto Technion schedule builder. It is a static site served from the `gh-pages` branch (`index.html`, `cheesefork.js`, `course-manager.js`) and uses Firebase.

**How it works:**
- **Course data** comes from a sister repo, `technion-sap-info-fetcher` (`courses_to_json.py`), which scrapes SAP into JSON on a schedule. Each course has a `general` object with Hebrew keys (`"מספר מקצוע"`, `"נקודות"`, `"מקצועות קדם"`, …) and a `schedule` array (groups with `"קבוצה"`, `"סוג"`, `"יום"`, `"שעה"`, `"חדר"`, `"מרצה/מתרגל"`).
- **Semesters** are keyed `YYYYSS` (`200` winter, `201` spring, `202` summer). `ci/semester_update.py` merges `technion-calendar-events/latest.json` and `last_semesters.json` to rewrite `availableSemesters`. A trailing `_` means the data comes from the "ug" source rather than SAP, which is an undocumented convention.
- **Storage:** signed-out schedules live in `localStorage`. Signed in (Google or email through Firebase Auth), schedules live in Firestore, keyed by user ID and semester.
- **Calendar export:** signed out, the `.ics` is generated in the browser. Signed in, it is uploaded to a **public, fixed URL under `files.cheesefork.cf`**, derived from the user ID and semester, and overwritten each time the export dialog opens.
- **Sharing:** a link that contains the user's ID shows the schedule live. **There is no way to revoke it** except deleting the schedule.

**What we keep:** course colors, the course list in the sidebar, the lightweight feel, the `YYYYSS` semester convention, and the SAP fetcher JSON as the catalog source.

**What we improve:**
| CheeseFork limitation | Cheesefork++ approach |
|---|---|
| Public ICS and share links cannot be revoked | Every outward link is a **random, revocable token** (`ics_out_tokens`). Tokens can be rotated in one click. |
| Access control lives in Firebase rules that aren't visible in the repo | **Postgres RLS** policies, version-controlled in `supabase/migrations`, tested with pgTAP. |
| Scraper JSON with Hebrew keys and no schema version | A **versioned importer** with Zod schema validation that fails loudly into an admin alert, never silently. |
| Implicit conventions (`_` suffix) | Explicit `semesters` table columns (`source`, `moodle_host`, dates). |
| Timetable only | Timetable, assignments, planning and community. |

### 3.2 Technion++ (`github.com/TheBooker66/Technion-Plus-Plus`)

**What it is:** a popular Manifest V3 browser extension (Chrome and Firefox). It auto-logs into Technion services, lists upcoming assignments, and has an "Organizer" (ארגונית++), Panopto tools, bulk downloads, a GPA calculator and bus times.

**How it gets assignments:**
- **Moodle** (`src/js/cal_moodle.ts`):
  1. Fetch `https://moodle26.technion.ac.il/calendar/export.php` and read `sesskey`.
  2. POST the export form (`events[exportevents]=all`, `period[timeperiod]=recentupcoming`).
  3. Read `calendarexporturl` and keep its `userid=…&authtoken=…` part.
  4. Fetch `…/calendar/export_execute.php?preset_what=all&preset_time=recentupcoming&userid=…&authtoken=…`, which returns **ICS**.
  - Parsing: unfold lines, split on `VEVENT`, read `SUMMARY`, `DTSTART`, `DESCRIPTION`, `CATEGORIES` (course number), `UID` (event id). Events whose title ends in "opens" are dropped.
- **GR++** (`service_worker.ts`, `TE_csCalendarCheck`): `https://grades.cs.technion.ac.il/cal/{UID}/{encodeURIComponent(password)}` returns ICS.
  - The homework id comes from `UID:[0-9.]+HW([0-9]+)`.
  - A `.PHW` entry means **submitted**.
  - An `icspasswordexpired` marker means the password has to be renewed.
  - Exam, lecture and tutorial titles are filtered out with Hebrew and English keyword lists. Items are kept for 30 days ahead.
- **WebWork:** a Moodle **LTI launch chain**. It finds the WebWork LTI link in each math course (`mod/lti/index.php?id=…`), follows up to three auto-submitting forms to `webwork.technion.ac.il`, and scrapes `#set-list-container`. Dates look like `DD.MM.YYYY @ HH:MM`. It runs every 8 h.
- **Login:** opens Microsoft SSO in a background tab with `login_hint`, and polls the tab with fixed retries.
- **State:** everything lives in `chrome.storage.local` (done IDs, seen flags, pins). It refreshes every 60 min.

**What we keep:** the ICS-based approach (stable and officially supported by Moodle), the "new" highlight, marking items done, the "opens" and exam/lecture noise filters, GR++ `.PHW` detection, and the expired-password signal.

**What we improve:**
| Technion++ limitation | Cheesefork++ approach |
|---|---|
| Runs only while the browser is open, polls hourly per device | **Server-side cron** (15–60 min, adaptive), so data is ready on any device, including the phone. |
| Every student fetches every course | **Per-course dedup:** one healthy feed in a course refreshes that course's assignments for everyone (§10.4). |
| Moodle host hardcoded (`moodle26`) | `semesters.moodle_host` plus **redirect detection** and an admin alert at year rollover. |
| Plaintext credentials in extension storage; a database credential hardcoded in the public repo | **No Technion passwords stored.** Feed URLs and the GR++ password are encrypted in **Supabase Vault**, decrypted only inside Edge Functions. Secrets live only in environment variables. |
| "Done" is a per-device checkbox | A **5-state status** plus progress, **synced across devices and partners**. |
| No planning, no community | Drag-to-plan, Google sync, crowd difficulty and hours, tips. |
| WebWork IDs synthesized from list position (fragile) | Canonical IDs from the set name plus course plus semester. Only the extension pushes them, in M4. |

### 3.3 Other inspiration (non-Technion)

| Product | What we borrow |
|---|---|
| **Notion** | Status pills grouped To-do / In progress / Complete, property rows, the peek-page pattern, the progress ring (from the user's own Notion setup). |
| **Cerca** (dating app) | The design language and palette (§4, §6): social proof as the hero element, anonymity with accountability, a curated daily set. |
| **Sunsama / Motion / Akiflow** | Drag tasks into the calendar, planned vs. estimated time, auto-scheduling. |
| **RateMyProfessor / course review sites** | Aggregated, k-anonymous difficulty data, adapted per assignment rather than per instructor. |

---

## 4. Design principles

### 4.1 Design reference: Cerca

The visual and interaction language follows **Cerca** ("Meet your mutuals", a Gen-Z dating app). The sources are the App Store screenshots the product owner provided and the public stylesheet of `cercadating.com`. We adopt Cerca's **principles and color theme**. We do **not** copy its logo, wordmark, mascots, illustrations or copy. Every asset is our own, and Cerca is credited only as internal inspiration.

| What Cerca does | Why it works | How it shows up in Cheesefork++ |
|---|---|---|
| A pale-blue **"13 mutuals · myles, jemma, sam, +10"** chip with a line-art doodle is the most prominent element on a profile | Social proof creates trust and curiosity at a glance | A **Classmate pulse chip** on every assignment page (and compact on cards): "34 started · 4 tips · ~12h". Social proof is our hero element too. |
| **Anonymous likes**, revealed only when both sides like each other | Lowers the cost of honest action | **Per-post anonymity** for insights and ratings, with identity kept on the server for accountability (D6, §8). |
| **A limited number of profiles each day** | Curation instead of infinite scroll; calm, not addictive | **"TODAY'S FOCUS"** shows at most 3 cards at the top of the sidebar, chosen by urgency. The full list sits below it. |
| **Warm cream paper** background with a noise texture, ink-black text | Feels human and personal, not a sterile dashboard | Cream app background (`#F6EFE7`), slightly lighter card surface, paper noise at about 4%. |
| **Heavy uppercase display headlines** ("SEE WHO KNOWS WHO", "YOU HAVE 5 MUTUALS") | Confident and scannable; gives the app its personality | Section headers in heavy uppercase: "TODAY'S FOCUS", "YOU HAVE 5 OPEN ASSIGNMENTS", "THIS WEEK". Everything else is quiet. |
| **Monoline doodles** (cupid, cyclists) | Playful and warm, and cheap to produce consistently | Our own doodle set: a student on a bike, a coffee cup, a deadline flag, a cheese wedge, a pencil, a pair of hands high-fiving. |
| **Black round action buttons** with white arrows | One obvious action per row | A black round "schedule ↑" or "open →" button on cards and list rows. |
| **A dashed "Choose someone for Ari" slot** | Shows empty space as an invitation | Dashed drop zones and empty slots: "Drag an assignment here", "Invite a partner for HW3". |
| **Lowercase heavy person names** ("ella smith") | Friendly and informal | Person names (partners, named authors) in lowercase heavy type. Assignment titles keep the casing from their source. |
| **Large rounded photo and avatar tiles** | Personal and tactile | Rounded-square avatars (20 px radius). Doodle avatars when there is no photo. |

### 4.2 Product principles

Each principle comes with what it **means** and what it **doesn't mean**, so that the team can use it to settle real decisions.

#### P1. Calendar is home
- **Means:** every feature leads back to time on the calendar. The default landing screen is the week view with the sidebar. An assignment without a work block is visibly "unplanned" (a dashed outline on its planned-hours meter).
- **Doesn't mean:** forcing people to plan. Students who only want the deadline list can collapse the calendar to an agenda view.

#### P2. Zero-entry by default
- **Means:** if a feed can supply a value, the user never types it. Courses come from the feeds, deadlines from Moodle and GR++, lessons from CheeseFork, and estimates from the crowd. Manual entry is a visible fallback, never the main path.
- **Doesn't mean:** hiding manual controls. Custom tasks and overrides are always one click away.

#### P3. Glanceable first, deep on demand
- **Means:** the sidebar answers "what's next and how am I doing?" in **under 2 seconds**: course color, title, due date, status, progress, and a pulse chip. The assignment page holds everything else.
- **Doesn't mean:** cramming. A card shows at most 4 lines. Anything more lives on the page.

#### P4. Hebrew-first, truly bidirectional
- **Means:** layouts are designed in RTL first and verified in LTR. Only logical CSS properties are used. Mixed Hebrew and English strings (course names like "מבוא למדמ"ח 234114", code identifiers, URLs) render correctly with `dir="auto"` and bidi isolation.
- **Doesn't mean:** a Hebrew-only product. English is a complete, first-class locale.

#### P5. Calm, not anxious
- **Means:** deadlines inform instead of alarming. The only alarm color is **overdue and not submitted**. Notifications are batched by default, quiet hours (Shabbat and holidays) are respected, and nothing shames the user (no streaks lost, no red counters everywhere).
- **Doesn't mean:** hiding urgency. Due-soon items rise into Today's focus, and "due in 48 h and not started" alerts arrive immediately.

#### P6. Help, never cheat
- **Means:** the community format pushes people toward *how to approach* an assignment, never *what the answer is*. There is a tag taxonomy, length limits, no long code blocks, an integrity checklist before the first post, and one-tap "contains solution" reporting.
- **Doesn't mean:** paranoia. Clarifications, errata and resources are encouraged.

#### P7. Privacy by default
- **Means:** personal status is private, and shared only with a partner the user chose. Aggregates show only with **k ≥ 5** contributors. Anonymous posts are never linked to a user in the client. We keep only the data we need, and export and delete are always available.
- **Doesn't mean:** a socially empty app. Aggregated, anonymous social proof is the core value.

#### P8. Fast and forgiving
- **Means:** every mutation is **optimistic** and can be **undone** (a 6 s toast). Drag never loses data. Interactions respond in under 100 ms. Lists show skeletons, never spinners.
- **Doesn't mean:** silent failure. A failed sync shows a small retry badge on the affected item.

#### P9. Respect the student's tools
- **Means:** we write into the student's real Google Calendar, publish an ICS feed, and offer a full data export. Students can leave at any time and keep their plans.
- **Doesn't mean:** two-way editing of *other* people's calendars. We only write to the "Cheesefork++" calendar we create.

#### P10. One loud thing per screen
- **Means:** in the Cerca idiom, each screen has exactly **one** hero element: the display headline, the pulse chip, or the black primary button. Everything else uses quiet type, muted colors and generous space.
- **Doesn't mean:** a bland UI. Doodles, butter-yellow accents and course colors bring warmth.

### 4.3 Experience principles: how it should feel

| Moment | Desired feeling | Design lever |
|---|---|---|
| First sync | "Whoa, it already knows everything." | A card-fan animation as assignments fly into the sidebar; the "YOU HAVE 14 OPEN ASSIGNMENTS" headline. |
| Sunday morning | "I've got this week under control." | A weekly plan view with a workload strip and Today's focus. |
| Dragging a card | "That was satisfying." | A springy lift, a snap to the 15-min grid, a block that turns solid in the course color, an undo toast. |
| Stuck on homework | "I'm not alone." | Setting **Stuck** surfaces the Community tab: "11 classmates were stuck here too · 3 clarifications". |
| Submitting | "Done, and that felt good." | A quick confetti doodle (unless reduced motion is on), the card dims and slides into Done, and a gentle "How hard was it?" prompt. |
| Deadline moved | "Good thing I know." | One calm notification, a "moved" badge, and affected blocks highlighted. |

---

## 5. UX specification

### 5.1 Information architecture

```
/                                   Marketing landing (public)
/login                              Google sign-in
/app                                Main: calendar + sidebar (default week view)
/app?view=day|week|month|agenda     Calendar views
/app/a/[assignmentId]               Assignment page (full page; also intercepted as a side peek over /app)
/app/t/[taskId]                     Custom task page (same layout as an assignment)
/app/c/[courseId]                   Course hub (P2): all assignments, aggregates, links
/app/onboarding/[step]              Onboarding wizard (resumable)
/app/settings/account               Profile, language, theme, Technion verification
/app/settings#plugins               Plugins: Moodle / GR++ / CheeseFork / WeBWorK, connect + health (one page each: #plugins/moodle)
/app/settings/calendars             Google account, overlay calendars, write-back calendar, ICS-out token
/app/settings/notifications         Channels, digest timing, quiet hours
/app/settings/privacy               Data export, delete account, anonymity defaults
/app/invite/[token]                 Partner invite acceptance
/admin/moderation                   Moderator queue (role-gated)
/admin/feeds                        Feed health dashboard (role-gated)
/feed/[token].ics                   Public ICS subscription of the user's work blocks + deadlines
/privacy, /terms, /integrity        Policies
```

- Routes are typed with the generated `PageProps<"/…">` and `LayoutProps<"/…">` helpers.
- `/app/a/[assignmentId]` is built with an **intercepting route** inside a **parallel `@peek` slot**. Clicking a card opens a peek panel over the calendar and updates the URL. A refresh or a shared link opens the full page.
- The locale is a user preference stored on the profile (and in a cookie for signed-out pages). It is **not** a URL segment, so links stay shareable between Hebrew and English users.

### 5.2 Navigation model

- **Top bar** (always visible): logo · semester switcher · ⌘K search · "Today" · view switcher (Day/Week/Month/Agenda) · notifications bell · avatar menu.
- **Sidebar** (start side: right in RTL, left in LTR): the assignment list. It can be collapsed with `[`.
- **Peek panel** (end side): the assignment or task page. Close it with `Esc`; open it full page with `⌘↵`.
- **Mobile:** a bottom tab bar with **Agenda · Calendar · Tasks · Inbox**. The peek becomes a full-screen sheet.

### 5.3 Core flows

Each flow is written as numbered steps with what the **user does** and how the **system responds**, followed by edge cases.

#### Flow A: Onboarding (target: under 3 minutes to a populated calendar)

| Step | User | System |
|---|---|---|
| A1 | Lands on `/`, clicks **"Start with Google"** | Google OAuth through Supabase. Basic scopes only (`openid email profile`), no calendar scope yet. |
| A2 | Chooses a language (Hebrew is preselected) | Sets `profiles.locale` and switches `dir` instantly. |
| A3 | Confirms the semester | The current semester is detected from `semesters` by date ("Winter 2026–27 · 202601"). A dropdown covers edge cases. |
| A3a | Picks a **faculty** | Sets `profiles.faculty`. It decides which tools are offered: GR++ only to Computer Science. |
| A3b | Picks the **tools to connect** (Moodle and CheeseFork are preselected, plus GR++ for Computer Science) | Saves `prefs.onboardingTools`. The next steps deal only with these; with none picked, onboarding goes straight to the courses. |
| A4 | **Connect Moodle**: a 3-step illustrated card: ① "Open your Moodle calendar export" (button deep-links to `https://{moodle_host}/calendar/export.php`) ② "Choose **All events** + **Recent and next 60 days** → **Get calendar URL** → Copy" (with an annotated screenshot) ③ "Paste the link here" | Live validation as the user pastes:<br>• host on the allow-list,<br>• path `export_execute.php`,<br>• `userid` and `authtoken` present.<br>The server then fetches the URL once (≤ 5 s): **"Found 23 events in 6 courses ✓"** plus a course list with colors. |
| A5 | **CheeseFork** (optional): pastes their CheeseFork calendar URL, or clicks "I don't use CheeseFork" | Parses lessons and exams: **"Found 6 courses, 14 weekly lessons, 6 exams ✓"**. |
| A6 | **Confirm courses**: a checklist merging the Moodle and CheeseFork courses, with an "add course" search over the SAP catalog | Creates `enrollments` with their sources. |
| A7 | **GR++** (shown only to Computer Science students who picked it): pastes the GR++ calendar link or password | Validates by fetching. Detects the expired marker. |
| A8 | **Google Calendar** (recommended, skippable): "Show your Google Calendar and add work blocks to it" | Incremental OAuth for calendar scopes. The user picks overlay calendars and we create a **"Cheesefork++"** secondary calendar. |
| A9 | **Done**: the calendar fills in. Cards fan into the sidebar with the headline "YOU HAVE 14 OPEN ASSIGNMENTS". A 3-step coachmark: ① drag a card ② set a status ③ open a card. | `profiles.onboarded_at` is set. The analytics event `onboarding_completed` fires. |

**Edge cases**
- *The pasted Moodle URL is the export page, not the export URL:* "That's the export page. Click **Get calendar URL** first", with the screenshot highlighted.
- *Wrong host* (e.g. last year's `moodle25`): "This looks like last year's Moodle. Use moodle26", with a deep link.
- *Token rejected or empty ICS:* "Moodle returned no events. Check 'All events' and 'Recent and upcoming'."
- *The student is in no CS course:* the GR++ step is skipped silently and can be added later in Settings.
- *Skipped steps* appear as a **setup checklist** card at the top of the sidebar ("2 of 4 connected") until done or dismissed.
- *Signed in on a phone:* steps A4 and A7 offer "Send this step to my email" so the student can copy the URL on a laptop.

#### Flow B: Plan an assignment by dragging

1. The user hovers a card. The cursor becomes `grab` and a drag handle appears at the card's start edge.
2. On drag start, the card lifts (scale 1.02, `--shadow-lg`) and a **ghost block** follows the pointer over the time grid. Its height is the **suggested session length**:
   - `clamp(30m, crowd_median_hours / suggested_sessions, 3h)`, where `suggested_sessions = ceil(median_hours / 2.5)`;
   - if there is no crowd data, use the personal estimate, otherwise **1.5 h**.
3. The time grid highlights a drop target snapped to 15 min. Conflicts with lessons or Google events show a striped warning on the ghost, but the drop is still allowed.
4. On drop:
   - a `work_block` is created optimistically and shown solid with a striped start edge in the course color;
   - a toast says **"Planned 1.5h for HW3 · Undo"** for 6 s;
   - a background job writes the event to Google and a small sync dot goes from gray to green.
5. Resizing and moving work like any calendar event. Double-click opens the block popover (assignment link, note, delete, "mark done").
6. If the block ends **after the deadline**, it gets a terracotta outline and the tooltip "This block is after the deadline (Thu 23:59)".
7. The card's **planned meter** updates: "6 / 12 h planned".

**Alternatives:** the black round **"↑ schedule"** button on the card, or `Shift+Enter`, opens a **"Schedule at…" popover**. It offers suggested free slots (the next 3 that fit) plus a date and time picker. This is the keyboard, mobile and accessibility path.

**Edge cases:** dropping onto the month view creates an all-day "work on" marker that becomes a timed block after the user picks a time. Dropping a Submitted assignment asks "This is already submitted. Plan anyway?". Partners each keep their own blocks.

#### Flow C: Update status and progress

1. Click the **status pill**. A popover lists the 5 statuses under the headers **TO-DO · IN PROGRESS · COMPLETE**, each with its colored dot. Keys `1`–`5` select one directly.
2. Click the **progress ring**. A popover has a slider (5% steps), quick chips **0 · 25 · 50 · 75 · 90 · 100**, and ←/→ for ±5.
3. Coupling rules (all overridable):
   - Progress rises above 0 while the status is *Not started* → the status becomes *In progress*, and an inline toast offers "Undo status".
   - The status is set to *Submitted* → progress becomes 100%. Setting *Final touches* when progress is below 75 suggests 90.
   - Progress is set to 100 → suggest *Final touches* (never auto-Submitted; submission is a deliberate act or comes from a feed).
   - The GR++ feed detects `.PHW` → the status becomes *Submitted* with the source label "auto · GR++".
4. With a partner, changes broadcast live through Realtime ("Dana moved this to Final touches").

#### Flow D: Assignment page

**Layout, top to bottom:**
1. **Header:** course color chip plus number and name · source icon chip (Moodle/GR++/WebWork/manual) · **title** (H1, display font) · due date with a relative countdown ("Thu 23:59 · in 2 days") · a "deadline moved ×2" history link when relevant.
2. **Property row:** Status pill · Progress ring · My estimate (h) · Planned (h) · Partner (avatar or a dashed "Invite" slot) · "Open in Moodle ↗".
3. **Classmate pulse chip** (hero): `🚲 34 started · 12 submitted · ~12h · difficulty ●●●○○`. Clicking it jumps to Community.
4. **Tabs:**
   - **Overview:** the description from the feed (sanitized HTML), attachments and links, the work blocks list ("Tue 16:00–17:30 · Thu 10:00–12:00" plus "+ plan more"), and the deadline history.
   - **My notes:** a rich-text editor (headings, checklists, links, inline math, short code). Shared with the partner if one exists. Autosaves with a "saved" indicator.
   - **Community** (§8): the difficulty and hours distribution, insights sorted by Top/New, and the composer.
   - **Activity:** feed changes, status changes (mine and my partner's), and my posts.

#### Flow E: Contribute knowledge

1. **Trigger points:** the status becomes Submitted; 48 h after entering *In progress*; manual "Add insight".
2. A **rating sheet** slides up (it doesn't block the page): "How hard was it?" (5 doodle faces, 1–5) · "Roughly how many hours?" (stepper with 0.5 h steps) · "Anything you wish you knew?" (optional). Buttons: **Skip** and **Share**.
3. On the first contribution, an **integrity checklist** must be confirmed:
   - "☐ No final answers, numbers or results"
   - "☐ No code longer than a few lines"
   - "☐ No full proofs or step-by-step solutions"
   - "☐ I've read the course's collaboration policy"
4. **Composer:** tag selector (Tip · Pitfall · Resource · Clarification · Errata) · body (≤ 1,000 characters, Markdown-lite) · **Post as: Anonymous / [my name]** toggle, which remembers the last choice · **Post**.
5. After posting: the item shows "Posted anonymously" or "Posted as noa levi". It can be edited for 15 min and deleted at any time.

#### Flow F: Partners

1. On the assignment page, the dashed slot **"Invite a partner for HW3"** opens a sheet that offers to copy an invite link or send it to a Technion email.
2. The invitee opens `/app/invite/[token]` and sees "noa levi invited you to share HW3 – Linked lists" with **Accept** and **Decline**.
3. On accept, a `partner_group` is created. From then on, status, progress and notes come from the **group state**. Each member's personal estimate stays separate. Both see the "Shared with noa" banner and presence avatars.
4. **Course-level partnering (P1):** "Use the same partner for all future HW in this course?" Yes creates a course-scoped group that new assignments inherit automatically.
5. **Leaving:** "Leave partnership" copies the group state into a personal state. Notes are copied, not deleted.

#### Flow G: Deadline change

1. Ingestion finds a changed `DTSTART` for a known event.
2. The system writes `assignment_versions`, updates `due_at`, and notifies enrolled users (immediately by default).
3. The card shows a butter-yellow **"moved"** tag for 72 h. The assignment page shows "Was Mon 23:59 → now Thu 23:59".
4. Work blocks that now fall after the deadline get the terracotta outline. If the deadline was **extended**, the user is offered "Re-plan?", which opens auto-plan.

#### Flow H: A feed breaks

1. After 3 consecutive auth-type failures (401/403, or an HTML login page instead of ICS), the feed's status becomes `broken`.
2. A yellow banner pinned at the top of the sidebar says: **"Moodle stopped updating · Reconnect"**. One email goes out, rate-limited to once per 72 h.
3. **Reconnect** opens onboarding step A4 inline. A successful paste clears the banner and triggers an immediate fetch.
4. Meanwhile, the user's courses still update through **other students' healthy feeds** (dedup, §10.4), and the banner says so: "Your courses are still updating thanks to classmates. Reconnect to restore your personal extensions."

#### Flow I: Custom task

`N` or "+ Task" opens a quick-add row: title · optional course · optional due date · estimate. Custom tasks behave like assignments (status, progress, notes, drag-to-plan) but are **private**: no community or pulse.

### 5.4 Interaction states

Every surface defines its **empty, loading, partial, error, stale and offline** states.

| Surface | Empty | Loading | Error | Stale / offline |
|---|---|---|---|---|
| Sidebar | Doodle (person in a hammock) + "NOTHING DUE. ENJOY IT." + "Add a task" | 4 skeleton cards with shimmer (reduced-motion: static) | "Couldn't load assignments · Retry" inline | "Last updated 3h ago" in subtle text with a refresh icon; offline shows a cached list with an offline pill |
| Calendar | The grid with a dashed hint at 10:00 today: "Drag an assignment here" | Grid shown immediately, events fade in | A toast for a failed Google overlay; lessons and blocks are unaffected | Google overlay marked "paused" |
| Assignment page | — | Header from cache, tabs skeleton | "This assignment was removed from Moodle" (soft-deleted) with an "Keep as personal task" option | Notes edits queued offline, synced on reconnect |
| Community tab | "Be the first to share how it went" + doodle | Skeleton insights | Inline retry | — |
| Pulse chip | "Not enough classmates yet (needs 5)" | Pill skeleton | Hidden | — |

### 5.5 Keyboard shortcuts

| Key | Action | Scope |
|---|---|---|
| `⌘K` / `Ctrl K` | Command palette (jump to an assignment, course or setting; run actions) | Global |
| `?` | Shortcut cheat-sheet | Global |
| `T` | Go to today | Calendar |
| `D` `W` `M` `A` | Day / Week / Month / Agenda | Calendar |
| `←` `→` | Previous / next period (mirrored in RTL) | Calendar |
| `[` | Toggle sidebar | Global |
| `J` / `K` | Next / previous card | Sidebar |
| `Enter` | Open peek | Sidebar |
| `⌘Enter` | Open full page | Sidebar / peek |
| `Shift Enter` | Schedule at… (keyboard drag) | Sidebar card |
| `S` then `1`–`5` | Set status | Card / page |
| `P` | Progress popover | Card / page |
| `N` | New task | Global |
| `Esc` | Close peek / popover | Global |
| `⌘Z` | Undo the last action | Global |

### 5.6 Notifications UX

| Event | Default channel | Default timing | Copy (English / Hebrew) |
|---|---|---|---|
| New assignment | Digest | Daily 08:00 | "3 new assignments: HW4 (Algo), Sheet 6 (Calc)…" / "3 מטלות חדשות: …" |
| Deadline moved | Push + in-app | Immediate | "HW3 deadline moved to Thu 23:59 (+3 days)" / "מועד ההגשה של HW3 הוזז ליום ה׳ 23:59" |
| Due in 48h, Not started | Push + in-app | Immediate (outside quiet hours) | "HW3 is due in 2 days and you haven't started. Plan 2h now?" |
| Due in 24h, not Submitted | Push | 24h before | "HW3 due tomorrow 23:59 · 60% done" |
| Work block starting | Push | 10 min before (**off** by default) | "Up next: HW3 · 16:00–17:30" |
| Partner changed status | In-app | Immediate | "dana moved HW2 to Final touches" |
| Feed broken | Email + banner | Once per 72h | "Your Moodle connection stopped updating" |
| Insight reply / upvote milestone | In-app | Batched | "Your tip on HW3 helped 25 classmates" |
| Weekly plan | Email | Sunday 08:00 | "Your week: 5 due, 9h planned of ~21h estimated" |

- **Quiet hours:** a user-configurable window (default 23:00–07:30). **Shabbat and holiday mode** is on by default and holds push notifications from Friday sundown to Saturday nightfall (computed for Haifa). Users can turn it off.
- **Channels:** in-app inbox (always on), web push (needs a PWA install on iOS 16.4+), email (Resend). A Telegram bot is optional in M3.

### 5.7 Microcopy, voice and tone

- **Voice:** a friend who is good at planning. Short, warm, confident, a little playful (the Cerca energy) and never preachy.
- **Headlines:** heavy, uppercase in English, short in Hebrew: "TODAY'S FOCUS" / "להיום"; "THIS WEEK" / "השבוע"; "YOU HAVE 5 OPEN ASSIGNMENTS" / "יש לך 5 מטלות פתוחות".
- **Hebrew grammar:** prefer **gender-neutral forms**: infinitive ("להוסיף משימה"), plural imperative ("גררו לכאן"), or noun phrases. Avoid gendered singular imperative unless the user has set a grammatical gender in their profile (optional setting: לשון פנייה: זכר / נקבה / רבים).
- **Numbers and dates:** Hebrew day names (יום א׳…יום ש׳), 24-hour time, `dd/mm`. Times use tabular figures.
- **Errors:** say what happened, why it matters, and what to do: "Moodle didn't answer. We'll retry in 15 minutes. Your data is safe."
- **Integrity copy** is firm but kind: "Share the path, not the destination."

**Core glossary** (the full table is in the appendix, §19.1):
| English | Hebrew |
|---|---|
| Assignment | מטלה |
| Due / deadline | מועד הגשה / דדליין |
| Work block | בלוק עבודה |
| Not started | טרם התחיל |
| Stuck | תקוע |
| In progress | בתהליך |
| Final touches | ליטושים אחרונים |
| Submitted | הוגש |
| Partner | שותף/ה להגשה |
| Classmate pulse | דופק הכיתה |
| Today's focus | להיום |

---

## 6. UI specification and visual design system

### 6.1 Layout

#### Desktop (≥ 1280 px), shown in LTR; RTL mirrors it
```
┌────────────────────────────────────────────────────────────────────────────────────┐
│ ◖logo◗  Winter 26–27 ▾   ( 🔍 Search or jump…  ⌘K )   [Today]  (D)(W)(M)(A)  🔔  ◉ │  64px top bar, --bg
├───────────────────────┬──────────────────────────────────────────┬─────────────────┤
│ SIDEBAR  336px        │ CALENDAR                                 │ PEEK  480px     │
│ --surface, r=28       │ --surface card, r=28, inset 12px         │ (optional)      │
│                       │                                          │ --surface       │
│ TODAY'S FOCUS         │      Sun 14  Mon 15  Tue 16  Wed 17  Thu │ --shadow-lg     │
│ ╭card╮ ╭card╮ ╭card╮  │ ⚑ deadline lane ─────⚑HW3────────⚑Sheet6│                 │
│                       │ 08 ┌lesson┐                              │ HW3 – Linked    │
│ ( filter pills )      │ 09 │234114│        ┌──────┐              │ lists           │
│ ALL · DUE SOON · DONE │ 10 └──────┘        │google│              │ (● In progress) │
│                       │ 11                 └──────┘              │ ◔ 40%  ⏱ 6/12h  │
│ ▾ 234114 מבוא למדמ"ח  │ 12        ╔work block╗                   │ (🚲 34 started) │
│   ╭card╮              │ 13        ║HW3 ░░░░░░║                   │ Overview Notes… │
│   ╭card╮              │ 14        ╚══════════╝                   │                 │
│ ▾ 104031 חדו"א 1מ'    │ …                                        │                 │
│   ╭card╮              │                                          │                 │
│ + Task                │                                          │                 │
└───────────────────────┴──────────────────────────────────────────┴─────────────────┘
```
- **Grid:** the app runs on a 4 px base. Panels float on `--bg` with a 12 px gutter, so the paper background shows between rounded panels, a Cerca touch.
- **RTL:** the sidebar is on the **right**, the peek on the **left**, time labels on the right, and ←/→ navigation mirrored. Calendar days still run **Sunday → Saturday** in reading direction.
- **Work week:** Sunday–Thursday is shown by default. Friday and Saturday can be toggled and appear automatically when they contain events.

#### Tablet (768–1279 px)
The sidebar becomes an overlay drawer, toggled with `[` or a top-bar button. The peek becomes a 70%-width sheet.

#### Mobile (< 768 px)
```
┌──────────────────────────┐
│ Winter 26–27 ▾     🔔 ◉  │
│ TODAY'S FOCUS            │
│ ╭ HW3 · Thu 23:59  (↑) ╮ │
│ ╭ Sheet 6 · Sun   (↑)  ╮ │
│ ──────────────────────── │
│ AGENDA                   │
│ 08:30 234114 Lecture     │
│ 12:00 ░ HW3 work block   │
│ 16:00 Gym (Google)       │
├──────────────────────────┤
│ Agenda  Calendar  Tasks  Inbox │
└──────────────────────────┘
```
- On touch, **(↑) schedule** opens the "Schedule at…" sheet with suggested slots. Long-press-drag in the calendar view is supported from M3 onward.

### 6.2 Assignment card (sidebar)

```
╭─────────────────────────────────────────────────╮   r=28, --surface, --shadow-sm, padding 16/20
│▌ 234114 · מבוא למדמ"ח             [NEW]   ◔ 40% │   course bar 4px at start edge · ink tag · ring
│  HW3 – Linked lists                              │   16px / 600 / --ink, 2-line clamp
│  (● In progress)   Thu 23:59 · in 2d       (↑)   │   status pill · mono meta · black round 32px
│  ▮▮▮▮▮▯▯▯▯▯ 6/12h planned   (🚲 34 started)       │   planned meter · compact pulse chip
╰─────────────────────────────────────────────────╯
```

| Element | Spec |
|---|---|
| Course bar | 4 px wide, full height, at the start edge, `--course-{n}` |
| Course line | 12 px Geist Mono for the number + 12 px body for the name, `--muted` |
| Tags | Ink tag (`--ink` bg, `--off-white` text, 11 px, 600, uppercase, r=999): **NEW** (for 72 h), **MOVED** (butter bg, ink text), **PAIR** |
| Title | 16 px, 600, `--ink`, 2-line clamp, `dir="auto"` |
| Status pill | §6.3 |
| Due meta | 13 px Geist Mono, `--muted`. Under 24 h it becomes `--ink` 600. Overdue shows a terracotta "Overdue" label. |
| Schedule button | 32 px black round button, `↑` glyph in off-white, tooltip "Schedule". Shows on hover on desktop and always on touch. |
| Planned meter | 10 segments of 4×8 px. Filled segments use the course color, empty ones `--line`. "6/12h planned". A dashed outline when there are 0 planned hours. |
| Pulse chip (compact) | `--sky` pill, 12 px, doodle icon + "34 started". Hidden until k ≥ 5. |
| States | Hover: lift 1 px + `--shadow-md`. Selected (peek open): 2 px `--ink` outline. Dragging: scale 1.02, `--shadow-lg`, rotation −1.5° (Cerca's playful tilt). Overdue and not submitted: `--overdue-tint` background. Submitted: opacity .6, moved to the collapsed **DONE** group. |

**Sidebar structure**
1. Setup checklist card (only until onboarding completes).
2. Feed health banner (only when something is broken).
3. **TODAY'S FOCUS** (display, 20 px uppercase). At most 3 cards ranked by `urgency = f(hours_to_due, remaining_work = estimate × (1 − progress), status)`. *Stuck* items get a boost.
4. Filter pills: **All · Due soon · Unplanned · Stuck · Done**, plus a search pill.
5. Course groups. The header shows the course color dot, number (mono), name, and open count. Groups collapse; the collapsed state persists.
6. **DONE** group, collapsed, showing this week's submitted items.
7. "+ Task" dashed row.

### 6.3 Status and progress

The semantics come from the product owner's Notion setup. The colors are re-tuned to the Cerca palette.

| Group | Status (en / he) | Dot / text | Pill background | Token |
|---|---|---|---|---|
| **TO-DO** | Not started / טרם התחיל | warm stone `#8A817A` | `#ECE6DE` | `--status-todo` |
| **IN PROGRESS** | Stuck / תקוע | lilac `#7B5EA7` | `#E9E1F4` | `--status-stuck` |
| **IN PROGRESS** | In progress / בתהליך | ink `#141110` | butter `#F5F334` | `--status-doing` |
| **COMPLETE** | Final touches / ליטושים אחרונים | pickle `#4F5F32` | mint tint `#DDEBC6` | `--status-polish` |
| **COMPLETE** | Submitted / הוגש | sky ink `#1F4E79` | sky `#D6E8F7` | `--status-done` |

- **Status pill:** height 24 px, r=999, padding 4/10, a 6 px dot, 13 px medium text. Status is never shown by color alone: there's always the dot and the label, and in compact mode an icon (○ ⚠ ◐ ✦ ✓).
- **Status popover:** 240 px wide, r=20, `--surface`, `--shadow-lg`. Group headers are 11 px uppercase `--subtle` (TO-DO / IN PROGRESS / COMPLETE). Rows are 36 px. The current item has a check at the end. Shortcuts 1–5 appear at the row end.
- **Progress ring:** 16 px SVG (24 px on the page), 2.5 px stroke. Track `--line`. The fill is the status dot color; **90–100% fills mint `#8EB849`**, which matches the owner's screenshot where 90% is green. The percentage label sits next to it in 13 px tabular mono, never inside the ring.
- **Progress popover:** a slider with a butter thumb plus quick chips `0 · 25 · 50 · 75 · 90 · 100`.
- **Overdue row:** background `--overdue-tint #F6DCD3`, label `--overdue-ink #9A3B22`. This is the **only** alarm color in the system (P5).

### 6.4 Visual design system

#### 6.4.1 Color tokens (light)

The values come from `cercadating.com`'s CSS custom properties, verified in its stylesheet, plus samples from the app screenshots. They are declared in `app/globals.css` under `@theme inline` so that Tailwind exposes them as utilities (`bg-surface`, `text-ink`, …).

| Token | Value | Use | Source |
|---|---|---|---|
| `--bg` | `#F6EFE7` | App background, with paper noise at ~4% | Cerca `--bg` / `theme-color` |
| `--surface` | `#FBF8EC` | Panels, cards, popovers | Cerca app screens |
| `--paper` | `#EFEBE7` | Inputs, search pills, icon chips, hover fill | Cerca `--paper` |
| `--off-white` | `#F0ECE0` | Text and logo on dark | Cerca `--off-white` |
| `--ink` | `#141110` | Primary text, black buttons, ink tags | Cerca `--ink` |
| `--muted` | `rgba(20,17,16,.72)` | Secondary text | Cerca `--muted` |
| `--subtle` | `rgba(20,17,16,.45)` | Placeholders, meta, group headers | derived |
| `--line` | `rgba(20,17,16,.10)` | Hairlines, tracks, dashed slots (`.35` for dashes) | Cerca `--line` |
| `--sky` | `#D6E8F7`; gradient `#E4F0FB → #CFE3F5` | Pulse chip, highlights, marketing hero | Cerca screenshots |
| `--sky-ink` | `#1F4E79` | Text on sky | derived |
| `--butter` | `#F5F334` | Brand accent: today marker, focus ring, "moved" tag, In progress pill, primary CTA on dark | Cerca `--butter` |
| `--butter-soft` | `#F6EF68` | Hover on butter, today column tint (at 25%) | Cerca `--butter-soft` |
| `--mint` | `#8EB849` | Success, 90–100% progress | Cerca `--mint` |
| `--pickle` | `#4F5F32` | Text on mint | Cerca `--pickle-green` |
| `--lilac` | `#7B5EA7` / tint `#E9E1F4` | Stuck | new, matched to the palette |
| `--overdue-tint` | `#F6DCD3` | Overdue row | new |
| `--overdue-ink` | `#9A3B22` | Overdue label, after-deadline outline | new |
| `--focus` | `0 0 0 3px #F5F334, 0 0 0 4.5px #141110` | Focus ring (butter halo with an ink edge, ≥ 3:1 on every surface) | new |
| `--shadow-sm` | `0 1px 2px rgba(42,30,24,.07), 0 4px 12px rgba(42,30,24,.05)` | Cards | Cerca rgba values |
| `--shadow-md` | `0 2px 4px rgba(42,30,24,.08), 0 12px 28px rgba(42,30,24,.10)` | Hover, popovers | derived |
| `--shadow-lg` | `0 30px 80px rgba(45,28,22,.16)` | Peek, modals, drag | Cerca `--shadow` |

#### 6.4.2 Course palette (12 colors)

Course colors are assigned deterministically: `hash(course_number) mod 12`, with collision avoidance among the user's own courses. The user can override a color. Each color has three variants: `bar` (the course bar and dots, ≥ 3:1 on `--surface`), `tint` (event backgrounds), and `ink` (text on the tint, ≥ 4.5:1).

| # | Name | bar | tint | ink |
|---|---|---|---|---|
| 1 | Sky | `#6FA8DC` | `#DCEBF8` | `#1F4E79` |
| 2 | Butter | `#D9C21E` | `#FBF6C4` | `#5A4E00` |
| 3 | Mint | `#8EB849` | `#E3EFD0` | `#3D4A22` |
| 4 | Lilac | `#9B7FC6` | `#ECE4F6` | `#4A3470` |
| 5 | Peach | `#F0A577` | `#FCE6D8` | `#7A3A14` |
| 6 | Terracotta | `#C9694A` | `#F6DDD3` | `#6E2A15` |
| 7 | Teal | `#4FA3A0` | `#D7EDEC` | `#1D4E4C` |
| 8 | Rose | `#D97D97` | `#F8E0E7` | `#6E2639` |
| 9 | Olive | `#8F8E3C` | `#ECEBD2` | `#45441A` |
| 10 | Sand | `#C2A27A` | `#F1E7DA` | `#5C4628` |
| 11 | Slate | `#7D8AA3` | `#E3E7EE` | `#333C4F` |
| 12 | Plum | `#9A5A86` | `#F0DFEA` | `#4E2442` |

Every value is checked by an automated contrast test in CI (§12.6).

#### 6.4.3 Dark theme

| Token | Dark value |
|---|---|
| `--bg` | `#141110` |
| `--surface` | `#1F1B19` |
| `--paper` | `#2A2522` |
| `--ink` (text) | `#F0ECE0` (off-white) |
| `--muted` | `rgba(240,236,224,.72)` |
| `--line` | `rgba(255,255,255,.08)` |
| Elevated (palette, modals) | Cerca's dark device-frame gradient: `linear-gradient(145deg, rgba(26,24,28,.96), rgba(75,78,88,.94) 26%, rgba(18,18,22,.98) 60%, rgba(88,92,108,.92))` with `inset 0 0 0 1px rgba(255,255,255,.14)` |
| Butter | stays `#F5F334` (accent and focus) |
| Status/course tints | re-derived at about 22% lightness with the same hue, inks lightened to keep ≥ 4.5:1 |

The theme follows the system by default, with Light / Dark / System in settings. A `<script>` in `<head>` sets `data-theme` before paint to avoid a flash.

#### 6.4.4 Typography

| Role | Family | Weights | Notes |
|---|---|---|---|
| **Display** | **Rubik** (Hebrew and Latin, `next/font/google`) | 800, 900 | The heavy rounded geometric grotesk that matches Cerca's headlines. UPPERCASE for Latin section headers, tracking −1%. Also used for lowercase person names. |
| **UI / body** | **Inter** (Latin; also Cerca's site font) + **Heebo** (Hebrew) | 400, 500, 600 | Combined with `unicode-range`: Hebrew glyphs render in Heebo and Latin in Inter in the same string. |
| **Mono** | **Geist Mono** (already in the repo) | 400, 500 | Course numbers, times, percentages, hours. `font-variant-numeric: tabular-nums`. |

| Step | Size / line height | Use |
|---|---|---|
| `text-meta` | 12 / 16 | Meta, captions, group headers (uppercase 11 px variant) |
| `text-pill` | 13 / 16 | Pills, chips, mono meta |
| `text-body` | 14 / 21 | Default UI text |
| `text-card` | 16 / 22 | Card titles |
| `text-h3` | 20 / 24 | Display: sidebar section headers ("TODAY'S FOCUS") |
| `text-h2` | 28 / 32 | Display: page sections, onboarding headlines |
| `text-h1` | 40 / 44 | Display: assignment title, "YOU HAVE 14 OPEN ASSIGNMENTS" |
| `text-hero` | 56–88 / 0.95 | Display: marketing only |

#### 6.4.5 Shape, space and elevation

| Token | Value | Use |
|---|---|---|
| `--r-pill` | 999 px | Pills, chips, search, icon buttons, round CTAs (Cerca's most frequent radius) |
| `--r-card` | 28 px | Cards, panels, calendar container (Cerca's main card radius) |
| `--r-tile` | 20 px | Event chips, avatars, popovers |
| `--r-input` | 16 px | Inputs, text areas |
| `--r-frame` | 38–48 px | Marketing device frames |
| Spacing | 4, 8, 12, 16, 20, 24, 32, 48, 64 | Card padding 16/20 · panel padding 24 · list rows 56–64 px |
| Borders | Mostly none; surfaces are separated by tone and shadow. Dashed `1.5px rgba(20,17,16,.35)` for slots and drop zones. | |
| Texture | `paper-noise.png` (our own, 600 × 600, ~4% opacity) on `--bg` only | |

#### 6.4.6 Iconography and illustration

- **Icons:** Lucide at 1.75 px stroke, 16/20/24 px. Directional icons (arrows, chevrons) are mirrored in RTL through a `.rtl-flip` utility. Source icons (Moodle, GR++, WebWork, CheeseFork, Google) are **generic glyphs**: a mortarboard, a terminal, a sigma, a cheese wedge, a calendar. We never use the services' logos.
- **Doodles:** our own **monoline set** with a 1.75–2 px `--ink` stroke, no fill, slightly wobbly lines, drawn on a 64 px grid and exported as inline SVG with `currentColor`. The v1 set has 16 drawings:

| Doodle | Used in |
|---|---|
| Student on a bike | Pulse chip ("classmates moving") |
| Two hands high-five | Partner invite, partner accepted |
| Hammock | Empty sidebar |
| Coffee cup with steam | Work-block popover, focus timer |
| Flag on a hill | Deadline lane marker, deadline-moved notification |
| Cheese wedge with a pencil | Logo-adjacent mark, loading, 404 |
| Lightbulb | Tip tag |
| Banana peel | Pitfall tag |
| Book stack | Resource tag |
| Magnifying glass over a page | Clarification tag |
| Eraser | Errata tag |
| Doodle faces 1–5 | Difficulty rating |
| Calendar with sparkles | Onboarding done |
| Broken plug | Feed broken |
| Moon and stars | Quiet hours, Shabbat mode |
| Paper plane | Submitted confetti alternative |

- **Avatars:** rounded squares (20 px radius) using the Google photo. Anonymous authors get a doodle avatar seeded per post, so it is not linkable across posts.

#### 6.4.7 Motion

| Token | Duration | Easing | Use |
|---|---|---|---|
| `--dur-fast` | 120 ms | `cubic-bezier(.2,.8,.2,1)` | Hover, press, pill color |
| `--dur-base` | 200 ms | `cubic-bezier(.2,.8,.2,1)` | Popovers, toasts, ring fill |
| `--dur-spring` | 320 ms | `cubic-bezier(.34,1.56,.64,1)` (slight overshoot) | Drag lift, drop snap, card enter |
| `--dur-slow` | 600 ms | ease-out | Onboarding card fan |

- **Card fan** (inspired by Cerca's rotated "memory deck"): on the first sync, up to 6 cards fan out (−8°, −4°, 6°, 10°) and then settle into the sidebar list with a 40 ms stagger.
- **Drop snap:** the ghost scales from 1.02 to 1.0 and its color fills in from the start edge.
- **Submitted:** a paper-plane doodle flies across the card (400 ms), then the card dims.
- `prefers-reduced-motion: reduce` turns these into opacity crossfades only, with no rotation, overshoot or flying elements.

#### 6.4.8 Cerca-idiom components

| Component | Spec |
|---|---|
| **Black round button** | 32 or 40 px, `--ink` background, off-white glyph, r=999. Hover: scale 1.05. Press: 0.95. One per row at most. |
| **Ghost icon chip** | 32 px circle, `--paper` background, `--ink` glyph. Used for source badges and secondary actions. |
| **Ink tag** | `--ink` background, `--off-white` text, 11 px / 600 / uppercase, r=999, padding 2/8. Labels: NEW · PAIR · 1ST (first contribution) · AUTO. |
| **Pulse chip** | `--sky` gradient, r=999 on cards and r=20 on the page (where it becomes a 2-line block like Cerca's "13 mutuals" card). Doodle at the start, **bold count**, muted detail ("noa, amit, +32"; named names only when they posted named). |
| **Search pill** | `--paper`, r=999, 40 px high, leading magnifier, placeholder `--subtle`. |
| **Dashed slot** | `1.5px dashed rgba(20,17,16,.35)`, r=20, centered `--subtle` text, hover fills with `--paper`. Used for partner invite, empty drop zones and "+ Task". |
| **Display header** | Rubik 900, uppercase (Latin), `--ink`, with an optional count in a butter highlight ("YOU HAVE ▮5▮ OPEN ASSIGNMENTS"). |

### 6.5 Calendar event styles

| Event type | Fill | Border / marker | Text | Interaction |
|---|---|---|---|---|
| **Lesson** (CheeseFork) | course `tint` | none | course `ink`. Mono time · type (lecture/tutorial) · room | Read-only. Popover shows course details. |
| **Exam** (CheeseFork) | `--ink` | none | off-white, "EXAM" ink tag | Read-only |
| **Google event** | `--paper` | 1 px `--line` | `--muted` | Read-only. "Open in Google ↗" |
| **Deadline** | — | ⚑ flag doodle in a 24 px **deadline lane** at the top of the day, plus a 2 px course-colored tick at the exact time | course `ink`, 12 px | Click opens the assignment peek |
| **Work block** | course `tint` with diagonal stripes (`repeating-linear-gradient`, 8 px, 6% ink) | 4 px solid course `bar` on the start edge | course `ink`, title + "work" | Drag, resize, delete. A sync dot in the corner. |
| **Work block after deadline** | same | + 2 px `--overdue-ink` outline | | Tooltip |
| **Today** | Column tinted with `--butter-soft` at 25% | A butter "now" line, 2 px, with an ink dot | | |

### 6.6 Component inventory

Each component lives in `components/` (see §12.1) with a Storybook-style story in `/dev/ui` (dev only).

| Component | Key props | States | Accessibility |
|---|---|---|---|
| `AppShell` | `sidebar`, `peek`, `children` | sidebar open/collapsed; peek open/closed | Landmarks: `banner`, `navigation`, `main`, `complementary` |
| `TopBar` | `semester`, `view` | — | Skip link "Skip to calendar" |
| `SemesterPicker` | `semesters[]`, `value` | past (read-only badge) | Listbox |
| `CommandPalette` | `groups` | empty, loading, results | `role=dialog`, combobox pattern |
| `Sidebar` | `focus[]`, `groups[]`, `filters` | loading, empty, error, stale | `nav` + headings per section |
| `CourseGroup` | `course`, `assignments[]`, `collapsed` | collapsed/expanded | `button[aria-expanded]` |
| `AssignmentCard` | `assignment`, `state`, `pulse`, `planned` | default, hover, selected, dragging, overdue, done, syncing | `role=button`; `aria-describedby` for status/due; `aria-grabbed` alternative via Shift+Enter |
| `StatusPill` / `StatusMenu` | `status`, `onChange` | 5 statuses, disabled | Menu pattern; keys 1–5 |
| `ProgressRing` / `ProgressPopover` | `value`, `status` | 0, 1–89, 90–100 | `role=progressbar` + `aria-valuenow`; the slider is `role=slider` |
| `FilterBar` | `filters`, `value` | — | Toggle buttons with `aria-pressed` |
| `CalendarView` | `view`, `range`, `events` | loading, overlay paused | Grid with labelled events; keyboard navigation between days |
| `EventChip` | `kind` (lesson/exam/google/deadline/block) | default, selected, conflict, after-deadline, syncing | `aria-label` "HW3 work block, Tuesday 16:00 to 17:30, Intro to CS" |
| `DragGhost` | `assignment`, `duration` | valid, conflict | Live region announces "Planned 1.5 hours on Tuesday 16:00" |
| `SchedulePopover` | `assignment`, `suggestions[]` | — | The keyboard and touch alternative to drag |
| `UndoToast` | `message`, `onUndo` | 6 s countdown | `role=status`; Undo is focusable; `⌘Z` |
| `PeekPanel` | `href` | loading, error | `role=dialog` (non-modal), Esc to close, focus trap off |
| `AssignmentHeader` | `assignment` | moved, removed | `h1` |
| `PropertyRow` | `state`, `partner`, `estimates` | — | — |
| `PulseChip` | `stats` | below k, loading | Text alternative |
| `NotesEditor` | `doc`, `onChange`, `presence` | saving, saved, offline, conflict | Toolbar with `aria-label`s; `dir="auto"` per block |
| `CommunityTab` → `DifficultyMeter`, `HoursHistogram`, `InsightCard`, `InsightComposer`, `ReportDialog` | `assignmentId` | empty, below k, loading | Histogram has a table fallback |
| `PartnerPanel` | `group` | none (dashed slot), pending, active | — |
| `FeedHealthBanner` | `feed` | warning, broken | `role=alert` (once) |
| `OnboardingStepper` | `step` | per-step valid, invalid, skipped | Steps announced |
| `EmptyState` | `doodle`, `title`, `action` | — | Decorative doodles get `aria-hidden` |
| `Skeleton` | `shape` | — | `aria-busy` on the parent |

### 6.7 Accessibility (WCAG 2.2 AA)

- **Contrast:** text ≥ 4.5:1, large and display text ≥ 3:1, UI boundaries and focus ≥ 3:1. Verified automatically for all tokens, both themes, and all 12 course colors (§12.6).
- **Keyboard:** everything is operable. The drag-and-drop alternative is `Shift+Enter` → Schedule popover (WCAG 2.5.7 *Dragging Movements*). The focus order follows the reading direction in both RTL and LTR.
- **Focus:** a visible `--focus` ring (butter halo + ink edge) on every interactive element. It is never suppressed.
- **Status:** never conveyed by color alone (dot + label + optional icon).
- **Target size:** ≥ 24 × 24 px (WCAG 2.5.8). Mobile primary targets are ≥ 44 px.
- **Screen readers:** a live region announces drop, undo, status change and sync errors. Calendar events have full `aria-label`s. Charts have table fallbacks.
- **Language:** `<html lang dir>` per locale. Mixed-direction content uses `dir="auto"` and `<bdi>`.
- **Motion:** `prefers-reduced-motion` is honored (§6.4.7).
- **Zoom:** layouts hold up to 200% zoom and 320 px width (reflow).

### 6.8 Marketing site (`/`)

- **Hero:** sky gradient background, a huge Rubik 900 uppercase headline ("EVERYTHING DUE. **EVERYTHING PLANNED.**", with "PLANNED" on a butter highlight), a subline ("Your Technion calendar, assignments and classmates' know-how, in one place."), and a black pill CTA "Start with Google". A dark rounded device frame shows the app with the card fan animation.
- **Three proof panels**, in the spirit of Cerca's App Store captions: "SEE WHAT'S DUE" · "PLAN IT IN YOUR CALENDAR" · "KNOW WHAT CLASSMATES KNOW".
- **Trust strip:** "We never ask for your Technion password" · "Anonymous when you want" · "Open your data anytime".
- **Copy style:** short, declarative, confident. Example: "Plan with classmates, not alone."
- **Brand guardrail:** our own wordmark and doodles. No Technion, CheeseFork or Cerca marks. Footer: "Not affiliated with the Technion."

---

## 7. Functional requirements

**Format:** each requirement has an ID, a priority (P0/P1/P2), a milestone, a description, the **API endpoints** it uses (all under `/api/v1`, see §10.3), and **acceptance criteria** in Given/When/Then form. Every user-facing behavior here goes through the API layer. The browser never talks to Supabase, Google, Moodle or GR++ directly (§10.2).

### FR-AUTH: Authentication and verification · P0 · M0

The user signs in with Google. The session is kept in **HttpOnly, Secure, SameSite=Lax cookies** that only our server reads. Technion verification is a separate OTP to a Technion address.

- **Endpoints:** `GET /api/auth/login` · `GET /api/auth/callback` · `POST /api/auth/logout` · `GET /api/v1/me` · `POST /api/v1/me/technion-verification` (send OTP) · `POST /api/v1/me/technion-verification/confirm`
- **Roles:** `user` → `verified` (Technion email confirmed) → `moderator` → `admin`.

**Acceptance criteria**
1. **Given** a signed-out visitor, **when** they click "Start with Google", **then** they are redirected through `/api/auth/login` to Google (PKCE), return to `/api/auth/callback`, and end on `/app/onboarding` (first time) or `/app` with session cookies set (`HttpOnly; Secure; SameSite=Lax; Path=/`).
2. **Given** a signed-in user, **when** any `/api/v1/*` request arrives without a valid session, **then** the response is `401` with `{ error: { code: "unauthenticated" } }` and no data.
3. **Given** a user enters `noa@campus.technion.ac.il`, **when** they request verification, **then** a 6-digit OTP is emailed. It expires in 10 min, allows at most 5 attempts, and at most 3 sends per hour.
4. **Given** a non-Technion address, **when** the user submits it, **then** `422 invalid_domain` is returned.
5. **Given** a verified user, **when** they open the composer, **then** posting is enabled. Unverified users see "Verify your Technion email to post".
6. The client JavaScript bundle contains **no** Supabase URL, anon key, or service key (a CI check greps the build output, §12.6).

### FR-SEM: Semesters · P0 · M0

- **Endpoints:** `GET /api/v1/semesters` · `PATCH /api/v1/me` (`current_semester`)
- `semesters` holds `code (YYYYSS)`, `starts_on`, `ends_on`, `moodle_host`, and `catalog_version`.

**Acceptance criteria**
1. **Given** today is within a semester's dates, **when** a new user onboards, **then** that semester is preselected.
2. **Given** a past semester is selected, **when** the user views it, **then** all data is read-only and a "Past semester" pill is shown.
3. **Given** a gap between semesters, **when** the user opens the app, **then** the upcoming semester is selected, falling back to the most recent one.

### FR-FEED-MOODLE: Moodle ICS feed · P0 · M1

- **Endpoints:** `POST /api/v1/feeds` (`kind: "moodle"`, `url`) · `POST /api/v1/feeds/validate` · `GET /api/v1/feeds` · `DELETE /api/v1/feeds/:id` · `POST /api/v1/feeds/:id/refresh`
- **Validation:**
  - `https:` scheme only;
  - host in `allowed_hosts` (`moodle2*.technion.ac.il`, kept in `app_config`);
  - path `/calendar/export_execute.php`;
  - required query parameters `userid` (digits) and `authtoken` (hex/alnum, 20–64 characters);
  - `preset_what` and `preset_time` are normalized server-side to `all` and `recentupcoming`.
- **Parsing:**
  - RFC 5545 line unfolding and text unescaping;
  - `VEVENT` → `UID` (Moodle event id + `@host`), `SUMMARY`, `DESCRIPTION`, `DTSTART`/`DTEND` (TZID-aware, with `Asia/Jerusalem` as the fallback), `CATEGORIES` (course shortname containing the course number), `LAST-MODIFIED`, `URL`.
- **Classification:**
  - titles matching `/(opens|נפתח|נפתחת)/i` → **opening event**, stored as `opens_at` on the matching assignment, not as a separate item;
  - `/(closes|due|להגשה|מועד הגשה)/i` or a Moodle due-type event → **assignment**;
  - quiz open/close pairs → one assignment with an `opens_at`/`due_at` window;
  - everything else → **course event** (shown on the calendar, not in the sidebar).
- **Course mapping:** the course number is extracted with `/\b(\d{6}|\d{8})\b/` from `CATEGORIES` or `SUMMARY`. 8-digit SAP numbers are normalized to the 6-digit display form, matched against `courses`, and unknown numbers are logged.

**Acceptance criteria**
1. **Given** a valid export URL, **when** the user pastes it, **then** `POST /feeds/validate` returns within ≤ 5 s `{ events: 23, courses: [{ number: "234114", name: "…" }, …] }`, and nothing is stored until the user confirms.
2. **Given** a URL on a non-allowed host, **then** the response is `422 host_not_allowed` and the server makes **no outbound request** (SSRF guard).
3. **Given** a confirmed feed, **then** the URL is stored only as a **Vault secret**. The `feeds` row holds just `secret_id`, `kind`, `status` and a masked display (`moodle26 · user 12345 · ••••a91f`).
4. **Given** an ICS with 3 events sharing a UID across two users' feeds, **when** both are ingested, **then** exactly one `assignments` row exists (dedup, FR-DEDUP).
5. **Given** an ICS whose body is an HTML login page, **then** the fetch counts as an `auth` failure, not a parse failure.
6. Fixture tests cover: folded lines, Hebrew text, `TZID=Asia/Jerusalem`, DST transitions (late March and late October), all-day events, quiz open/close pairs, and an empty calendar.

### FR-FEED-GRPP: GR++ (grades.cs) ICS feed · P1 · M2

- **Endpoints:** the same `/api/v1/feeds` endpoints with `kind: "grpp"`. The input is either the full `https://grades.cs.technion.ac.il/cal/{uid}/{password}` URL or a `uid` + `password` pair.
- **Parsing:**
  - `SUMMARY` (including `SUMMARY;LANGUAGE=…`);
  - the homework id from `UID` matching `/HW(\d+)/`;
  - a submission marker from a `UID` containing `.PHW` (a submitted homework);
  - `DTSTART` (default time 23:59 Asia/Jerusalem if date-only).
- **Filtering:** titles matching the configurable ban list (exam, moed, lecture, tutorial, late, מבחן, מועד, הרצאה, תרגול) are dropped.
- **Expiry:** an `icspasswordexpired` marker sets the feed `status = 'expired'`.

**Acceptance criteria**
1. **Given** an ICS containing `HW3` and a matching `.PHW` item, **when** it is ingested, **then** the user's state for HW3 becomes **Submitted** with `source = 'auto_grpp'`, and the activity log says "auto · GR++".
2. **Given** a user later manually sets the status back to In progress, **then** the auto rule doesn't override it again for that assignment (a manual override wins).
3. **Given** the expiry marker, **then** the feed shows the "GR++ password expired · Renew" banner and one email is sent.
4. Exam and lecture events never appear in the sidebar.

### FR-FEED-CF: CheeseFork and generic ICS · P0 · M1

- **Endpoints:** `/api/v1/feeds` with `kind: "cheesefork"` or `"ics"`.
- **CheeseFork:** allowed host `files.cheesefork.cf` (plus `app_config` overrides). Lessons → `calendar_events(kind='lesson')`, exams → `kind='exam'`. The course number is parsed from the summary and enrollments are proposed from it.
- **Generic ICS** (Outlook, Apple, university calendars): `https` only, with `webcal://` normalized to `https`. A DNS resolution check blocks private IP ranges. Response limits: 2 MB and 10 s.

**Acceptance criteria**
1. **Given** a CheeseFork URL, **when** validated, **then** the response lists the detected courses with lesson counts, and the confirm step creates `enrollments(source='cheesefork')`.
2. **Given** a recurring lesson (`RRULE`), **then** occurrences are expanded server-side for the semester range, with `EXDATE` honored.
3. **Given** a generic ICS URL that resolves to `10.0.0.5`, **then** `422 host_not_allowed`.

### FR-DEDUP: Canonical assignments · P0 · M1

- **Canonical key:** `(semester, course_id, source, external_id)`.
  - Moodle: `external_id` = the event id from `UID`. Moodle course-module due events are shared course events, so every enrolled student's feed carries the same id.
  - GR++: `external_id` = `HW{n}`.
  - WebWork (M4): the set name.
- **User-specific variations** (an extension shows as a different due date for the same module, or an override event) → `user_assignment_overrides(user_id, assignment_id, due_at)`, so the canonical row keeps the course-wide date.
- **Manual or crowd entries** (no external id): a fuzzy merge suggestion when the title similarity is ≥ 0.8 (trigram) **and** the due dates are within ±1 h. Merging needs confirmation by 2 users or a moderator.

**Acceptance criteria**
1. **Given** 120 students in course 234114 with healthy feeds, **then** HW3 exists once, and each student's state references the same `assignment_id`.
2. **Given** student A has an extension to Sunday, **then** A sees Sunday (with an "extended" tag) and everyone else sees Thursday.
3. **Given** the same event in two semesters (e.g. a re-used Moodle course), **then** it is distinct per semester.

### FR-CHANGE: Change detection · P1 · M1

- Each ingestion diffs the incoming items against stored ones on `title`, `due_at`, `opens_at`, `description_hash` and `url`.
- A change writes an `assignment_versions` row (old/new, `detected_at`, `source_feed_id`) and enqueues `notifications(kind='deadline_moved'|'updated')` for enrolled users.
- **Removal:** an item missing from **all** healthy feeds of the course for 2 consecutive polls gets `removed_at` set (soft delete).

**Acceptance criteria**
1. **Given** the due date moves from Mon 23:59 to Thu 23:59, **then** within one poll cycle the card shows **MOVED**, the page shows the history, and a notification is created for each enrolled user.
2. **Given** an item disappears from one student's feed only (e.g. their access changed), **then** it is **not** removed for others.
3. **Given** a removed assignment that a user has notes on, **then** the page offers "Keep as a personal task".

### FR-CAL: Calendar · P0 · M1

- **Endpoints:** `GET /api/v1/calendar?from&to` returns a merged, typed event list: lessons, exams, deadlines, work blocks, and the Google overlay (if connected).
- **Views:** Day, Week (default), Month, Agenda. The week starts on Sunday, the time zone is `Asia/Jerusalem`, and display respects the user's locale.

**Acceptance criteria**
1. **Given** a week range, **then** the response is ≤ 300 ms (p95, warm) and contains only events the user may see.
2. **Given** a Google overlay failure, **then** the endpoint still returns the other layers with `meta.partial = ["google"]`, and the UI shows the "paused" state.
3. **Given** RTL, **then** the time axis is on the right and days still run Sun → Sat in the reading direction.

### FR-SIDEBAR: Assignment sidebar · P0 · M1

- **Endpoints:** `GET /api/v1/assignments?semester&status&course&q` returns the assignments for the user's enrollments, each joined with **the user's (or the group's) state**, overrides, planned hours, and pulse stats (only when k ≥ 5).
- Includes the **Today's focus** computation (server-side, so it is the same on every device).

**Acceptance criteria**
1. **Given** 100 assignments, **then** the sidebar renders in under 200 ms after the data arrives, with virtualization above 60 cards.
2. **Given** the filter "Unplanned", **then** only open assignments with 0 planned hours are shown.
3. **Given** an overdue, unsubmitted assignment, **then** the card has the overdue tint and sorts to the top of its course group.
4. Today's focus never shows more than 3 cards and never shows Submitted items.

### FR-DND: Drag to schedule (work blocks) · P0 · M1

- **Endpoints:** `POST /api/v1/work-blocks` · `PATCH /api/v1/work-blocks/:id` · `DELETE /api/v1/work-blocks/:id` · `GET /api/v1/assignments/:id/suggested-slots`
- The request body is validated with Zod: `{ assignmentId | taskId, startsAt, endsAt }`. Duration is 15 min–8 h, snapped to 15 min.

**Acceptance criteria**
1. **Given** a card is dropped at Tue 16:00, **then** the block appears instantly (optimistic), the `POST` returns `201` with the block, and an Undo toast shows for 6 s.
2. **Given** Undo, **then** a `DELETE` is sent, or the `POST` is cancelled if it is still in flight, and the UI reverts.
3. **Given** the `POST` fails, **then** the block shows a retry badge, and after 3 failures it reverts with an error toast.
4. **Given** Google is connected, **then** the block appears in the user's "Cheesefork++" Google calendar within 60 s (p95).
5. **Given** a block ends after the deadline, **then** it renders with the after-deadline outline.
6. **Keyboard:** `Shift+Enter` on a focused card opens the Schedule popover with the 3 nearest free slots ≥ the suggested duration before the deadline.

### FR-STATUS: Status and progress · P0 · M1

- **Endpoints:** `PATCH /api/v1/assignments/:id/state` with `{ status?, progress?, myEstimateHours? }` and an `If-Match: <version>` header for optimistic concurrency.
- **Status enum:** `not_started | stuck | in_progress | final_touches | submitted`. Progress is an integer 0–100.
- **Coupling rules:** as in §5.3 Flow C, implemented **server-side** so they are consistent everywhere, with the resulting fields returned.

**Acceptance criteria**
1. **Given** progress 0→30 with status Not started, **then** the response has `status: "in_progress"` and `coupled: ["status"]`, and the UI shows "Undo status".
2. **Given** status → Submitted, **then** progress = 100.
3. **Given** a stale `If-Match`, **then** `409 version_conflict` is returned with the current state, and the UI refreshes and re-applies the user's change if it doesn't conflict.
4. **Given** a partner group, **then** the change is applied to the group state and pushed to the partner within 2 s (FR-REALTIME).

### FR-PAGE: Assignment page · P0 · M1

- **Endpoints:** `GET /api/v1/assignments/:id` (details, versions, my blocks, state, partner, pulse) · `GET /api/v1/assignments/:id/activity`
- The description is HTML from Moodle, **sanitized server-side** with an allow-list (DOMPurify or `sanitize-html`): links are rewritten to `rel="noopener noreferrer" target="_blank"` and images are proxied or stripped.

**Acceptance criteria**
1. **Given** the user isn't enrolled in the course, **then** the response is `404` (not `403`, so the assignment's existence doesn't leak).
2. **Given** a description containing `<script>` or `onerror=`, **then** the response contains no executable content.
3. **Given** a peek opened from the sidebar, **then** the URL becomes `/app/a/:id`, and a refresh renders the full page.

### FR-NOTES: Notes and checklist · P0 · M1

- **Endpoints:** `GET /api/v1/assignments/:id/notes` · `PUT /api/v1/assignments/:id/notes` (debounced 800 ms, `If-Match`)
- The notes are a Tiptap JSON document, ≤ 200 KB, with a schema allow-list for nodes and marks.

**Acceptance criteria**
1. **Given** typing, **then** the content autosaves within 1 s of pausing, and the indicator goes from "Saving…" to "Saved".
2. **Given** offline, **then** edits queue locally (IndexedDB) and sync on reconnect. On conflict, a "Your partner also edited, keep both?" dialog appears (both versions are kept as sections).
3. **Given** partners, **then** both see presence ("dana is editing").

### FR-CUSTOM-TASK: Personal tasks · P0 · M1

- **Endpoints:** `POST /api/v1/tasks` · `PATCH /api/v1/tasks/:id` · `DELETE /api/v1/tasks/:id` · `GET /api/v1/tasks`

**Acceptance criteria**
1. Tasks support status, progress, notes, estimates and work blocks exactly like assignments.
2. Tasks never appear in community aggregates or to other users.

### FR-COMMUNITY: Ratings and insights · P1 · M2

The full system is described in §8.

- **Endpoints:** `GET /api/v1/assignments/:id/community` (aggregates + insights page) · `POST /api/v1/assignments/:id/ratings` · `POST /api/v1/assignments/:id/insights` · `PATCH /api/v1/insights/:id` (15-min edit window) · `DELETE /api/v1/insights/:id` · `POST /api/v1/insights/:id/vote` · `POST /api/v1/insights/:id/report`

**Acceptance criteria**
1. **Given** fewer than 5 distinct raters, **then** the aggregates are `null` with `reason: "below_k"`. This is enforced in SQL, not only in the UI.
2. **Given** an anonymous insight, **then** the API response **never** includes `author_id` or the author's name, for any role except `admin` on the moderation endpoints.
3. **Given** an unverified user, **then** `POST` returns `403 verification_required`.
4. **Given** 3 "contains solution" reports from distinct users, **then** the insight is auto-hidden and enters the moderation queue.
5. **Given** an insight with a code block longer than 3 lines, **then** `422 code_block_too_long` is returned.

### FR-PARTNER: Partners · P1 · M2

- **Endpoints:** `POST /api/v1/partner-invites` (`assignmentId` or `courseId`, optional `email`) · `GET /api/v1/partner-invites/:token` · `POST /api/v1/partner-invites/:token/accept` · `POST /api/v1/partner-invites/:token/decline` · `DELETE /api/v1/partner-groups/:id/members/me`
- Invite tokens are 32-byte random strings, stored hashed, valid for 7 days and single-use.
- A group has at most 3 members (Technion courses sometimes allow trios).

**Acceptance criteria**
1. **Given** acceptance, **then** a `partner_group` exists, both members' states for that assignment point at the group state, and the earlier personal states are archived.
2. **Given** a member leaves, **then** they get a copy of the group state as a personal state.
3. **Given** a course-level partnership, **then** new assignments in that course start with a group state automatically.
4. Partners' work blocks are **not** shared (D8). Showing them as free/busy is an open question (§18).

### FR-REALTIME: Live updates · P1 · M2

- **Endpoint:** `GET /api/v1/stream` is a **Server-Sent Events** stream, authenticated by the session cookie. The server subscribes to Supabase Realtime (Postgres changes and presence) **on behalf of the user** and forwards only the events that user may see: their state rows, group states, assignment changes in their courses, and notifications.
- The stream reconnects with `Last-Event-ID`. A heartbeat goes out every 25 s. If streaming isn't available, it falls back to polling `GET /api/v1/changes?since=` every 30 s.

**Acceptance criteria**
1. **Given** partner A changes status, **then** partner B's UI updates within 2 s (p95).
2. **Given** the stream drops, **then** the client reconnects with exponential backoff, catches up with `changes?since`, and loses no events.
3. The browser never opens a connection to `*.supabase.co`, verified by the CSP `connect-src 'self'` (§10.6).

### FR-GCAL: Google Calendar two-way sync · P1 · M2

- **Endpoints:** `GET /api/v1/integrations/google/connect` (incremental OAuth, offline access) · `GET /api/v1/integrations/google/callback` · `GET /api/v1/integrations/google/calendars` · `PUT /api/v1/integrations/google/overlay` (selected calendar ids) · `DELETE /api/v1/integrations/google` · `POST /api/webhooks/google-calendar` (push channel)
- **Scopes:** `calendar.calendarlist.readonly` + `calendar.events.readonly` (overlay) + `calendar.app.created` (create and manage the dedicated "Cheesefork++" calendar).
- **Tokens:** the refresh token is stored in **Vault**. Access tokens live only in memory on the server.
- **Overlay:** `events.list` with `syncToken` incremental sync, triggered by push notification channels (`events.watch`, renewed before expiry), plus a 10-minute safety poll.
- **Write-back:** each block becomes a Google event in the dedicated calendar with `extendedProperties.private.cfpp_block_id`. Edits to that event in Google (time or delete) are pulled back through the same sync.

**Acceptance criteria**
1. **Given** a block created in the app, **then** it appears in Google within 60 s (p95).
2. **Given** the user moves that event in Google, **then** the app's block moves within 2 min (push), or within 10 min (poll fallback).
3. **Given** the user deletes it in Google, **then** the block is deleted in the app, and a "Deleted in Google · Restore" toast shows on the next visit.
4. **Given** token revocation, **then** the integration is marked disconnected, the overlay is hidden, and a reconnect banner appears.
5. **Launch constraint:** the OAuth app must pass Google verification for these scopes. Until then it runs with ≤ 100 test users (§17).

### FR-ICS-OUT: ICS subscription feed · P1 · M2

- **Endpoints:** `GET /feed/:token.ics` (public, token-authenticated, `Cache-Control: private, max-age=300`) · `POST /api/v1/ics-tokens` (create or rotate) · `DELETE /api/v1/ics-tokens/:id`
- **Content:** work blocks + deadlines (+ lessons, optional). Each event has a stable `UID` (`block-{id}@cfpp`).

**Acceptance criteria**
1. **Given** a rotated token, **then** the old URL returns `404` immediately.
2. The token is 32 random bytes in base64url and is stored hashed (SHA-256).

### FR-NOTIF: Notifications · P1 · M3

- **Endpoints:** `GET /api/v1/notifications?cursor` · `POST /api/v1/notifications/read` · `GET|PUT /api/v1/notification-prefs` · `POST /api/v1/push-subscriptions` · `DELETE /api/v1/push-subscriptions/:id`
- **Delivery:** the `/api/cron/notify` worker (every minute) batches pending notifications by user, applies preferences, quiet hours and Shabbat mode, then sends web push (VAPID) and email (Resend digest).

**Acceptance criteria**
1. **Given** quiet hours, **then** push notifications are held until the window ends (an immediate-class notification is delivered at the end of the window).
2. **Given** the daily digest is set to 08:00, **then** exactly one email per day is sent, and none if it would be empty.
3. Every email has a one-click unsubscribe link per category (`List-Unsubscribe`).

### FR-SETTINGS: Settings and data rights · P0 · M1

- **Endpoints:** `GET|PATCH /api/v1/me` · `GET /api/v1/me/export` (ZIP: JSON + ICS) · `DELETE /api/v1/me` (two-step confirmation)

**Acceptance criteria**
1. **Given** "Delete account", **then**:
   - personal data is deleted within 30 days (immediately removed from all reads);
   - Vault secrets are destroyed;
   - Google tokens are revoked;
   - insights stay as **anonymous** if the user chooses that, otherwise they are deleted;
   - ratings stay only as anonymized aggregates.
2. **Given** an export request, **then** a ZIP is generated within 60 s and contains all of the user's data.

### FR-ADMIN: Moderation and operations · P1 · M2

- **Endpoints:** `GET /api/v1/admin/reports?status` · `POST /api/v1/admin/reports/:id/resolve` (`hide`, `restore`, `strike`, `ban`) · `GET /api/v1/admin/feeds/health` · `GET|PUT /api/v1/admin/config`
- Every admin endpoint checks `role ∈ {moderator, admin}` on the server and writes an `audit_log` row.

**Acceptance criteria**
1. **Given** a moderator action, **then** an audit record stores the actor, target, action, reason and timestamp.
2. **Given** a non-admin calls an admin endpoint, **then** `404` is returned (the endpoint doesn't reveal it exists).

---

## 8. Community and academic-integrity system

### 8.1 What students contribute

| Input | Format | Who | When prompted |
|---|---|---|---|
| **Difficulty** | 1–5 (doodle faces: 😌 → 🥵) | Verified, enrolled | After Submitted, or 48 h in progress |
| **Hours spent** | 0.5–60 in 0.5 steps | Verified, enrolled | Same prompt |
| **Insight** | Tag + text ≤ 1,000 characters | Verified, enrolled | Any time |
| **Vote** | +1 / −1 on insights | Verified, enrolled | Any time |
| **Report** | Reason + optional note | Any enrolled user | Any time |

**Insight tags**
| Tag | Doodle | Meant for | Example |
|---|---|---|---|
| **Tip** | Lightbulb | Approach, strategy, time management | "Draw the recursion tree before coding Q2. It took me 10 min and saved 2h." |
| **Pitfall** | Banana peel | Common mistakes, gotchas | "The autograder runs with -O0, so recursion depth matters." |
| **Resource** | Book stack | External material | "Tutorial 5 slides 12–18 cover exactly the Q3 technique." |
| **Clarification** | Magnifier | Ambiguities, official forum answers | "Staff confirmed on the forum: n ≥ 1 in Q4." |
| **Errata** | Eraser | Mistakes in the assignment | "Q1(b) has a typo: should be ≤, not <. Fixed in v2 of the PDF." |

### 8.2 Integrity guardrails

The guardrails work in layers, from prevention to response:

1. **Framing:** the composer placeholder reads "Share the path, not the destination". The tags themselves steer toward approach, not answers.
2. **First-post checklist** (all four boxes are required, the confirmation is stored with a timestamp): no final answers, no long code, no full proofs, "I've read my course's collaboration policy".
3. **Structural limits:**
   - text ≤ 1,000 characters;
   - code blocks ≤ 3 lines;
   - no file attachments;
   - links allowed (resources), shown with their domain;
   - images not allowed in v1.
4. **Heuristic pre-check** (on the server at `POST`): flags posts with a high density of math or code, numeric "final answer" patterns (`= 42`, `answer is`, `התשובה היא`), or long LaTeX. Flagged posts get a soft prompt asking the author to review, and publish with a `needs_review` flag that sends them to the moderator queue. They stay visible.
5. **Optional LLM classifier** (M3, behind a feature flag): asks "does this reveal a solution?" and returns a score. High scores require moderator approval before the post is visible.
6. **Community reporting:** "Contains solution" is the first report reason. **3 distinct reports** (or 2 + a ratio of 30% of viewers who voted) **auto-hide** the post until a moderator reviews it.
7. **Moderation:** a queue in `/admin/moderation` with actions hide / restore / edit-redact / strike. **3 strikes** means a 30-day posting ban. A ban appeal goes by email.
8. **Course opt-out:** if a course's staff asks, the Community tab for that course is disabled (an `app_config.community_disabled_courses` list), and the pulse shows only aggregate status.

### 8.3 Anonymity model (D6)

| Layer | Named post | Anonymous post |
|---|---|---|
| Database (`insights.author_id`) | Stored | **Stored** (needed for accountability, rate limits, strikes) |
| API to other students | `author: { displayName, avatarUrl }` | `author: null`, `anonymousHandle: "Classmate · 🦉"` (a per-post random doodle avatar, not linkable between posts) |
| API to the author | `mine: true` | `mine: true` (so the author can edit and delete) |
| API to moderators | Name | Hidden by default. "Reveal author" is an **admin-only** action with a stated reason, written to `audit_log` |
| Votes | Never shown per user | Never shown per user |
| Ratings (difficulty, hours) | Always anonymous, aggregate only | — |

- The author is identified through `SECURITY DEFINER` SQL functions. The API layer builds the response DTO and **drops `author_id`** for anonymous posts before serializing. Two layers enforce this (§10.6).
- **Re-identification guard:** for anonymous posts the API returns the time only at day granularity, so a post can't be tied to a moment when only one person was online.

### 8.4 Aggregates and k-anonymity

| Aggregate | Formula | Minimum k |
|---|---|---|
| Difficulty | Mean + 5-bucket distribution | 5 distinct raters |
| Hours | Median + IQR, histogram in 2 h buckets | 5 |
| Started % | Share of enrolled active users with a status other than not_started | 5 users with state |
| Submitted % | Share with submitted | 5 |
| Stuck now | Count of users with status = stuck (shown as "a few" if < 5) | 5 |

- The aggregates are computed by SQL functions (`assignment_pulse(assignment_id)`) that return `NULL` below k. They are cached in a `assignment_stats` materialized table, refreshed by the ingestion and state-change triggers (debounced to 60 s).
- **Small-course rule:** if the course has fewer than 10 enrolled users, percentages are shown only as ranges (e.g. "about half").

### 8.5 Ranking

`score = (up − down) / (age_hours + 2)^0.8`, plus a **+2 pin boost for Clarification and Errata in the first 72 h** (time-sensitive information). Sort options: **Top** (default), **New**, **Tag**.

### 8.6 Abuse limits

| Action | Limit |
|---|---|
| Insights | 5 per assignment per user per day; 30 per user per day |
| Votes | 200 per user per day |
| Reports | 20 per user per day; repeated reports of the same post are de-duplicated |
| OTP sends | 3 per hour, 10 per day |
| Partner invites | 20 per day |

Limits are enforced in the API layer with a shared store (Upstash Redis, or a Postgres `rate_limits` table with an atomic upsert). The response is `429` with `Retry-After`.

---

## 9. Recommended additional features

These features are chosen because each one strengthens the core loop: **capture → plan → do → share**. Each has a rationale, a short UX sketch, and a milestone.

### 9.1 Workload heatmap and overload warning (P1 · M3)
- **Why:** the most painful Technion weeks are the ones with 4 overlapping deadlines. Seeing them 2 weeks ahead changes behavior.
- **UX:** a thin strip above the calendar with one cell per day for the next 4 weeks. Each cell's color goes from paper to butter to terracotta by `required_hours / free_hours`. Clicking a cell jumps to that week. A banner appears when a week passes 80%: "Week of 12/1 looks heavy: ~26h of work, 18h free. Start HW4 early?"
- **Data:** crowd median hours (or the user's own estimate) × (1 − progress), spread over the days before the deadline. Free hours = waking hours (08–23) minus lessons and Google events.

### 9.2 Auto-plan (P1 · M3)
- **Why:** turns "I should plan" into one click. This is the main reason planners use Motion or Sunsama.
- **UX:** a "Plan this for me" button on the card or page → a preview of 2–5 suggested blocks before the deadline, shown as dashed ghost blocks on the calendar → **Accept all** / adjust / cancel.
- **Algorithm:**
  1. `remaining = estimate × (1 − progress) − planned`.
  2. Pick candidate slots in free windows that respect the user's preferences (preferred hours, max 3 h per block, max 6 h per day, buffer around lessons, no Shabbat by default).
  3. Use earliest-deadline-first across the user's open assignments, so planning one item doesn't starve another.
  4. Leave the final 12 h before the deadline as buffer.

### 9.3 Focus timer on work blocks (P2 · M3)
- **Why:** real hours make the crowd estimates trustworthy, and they teach students their own planning bias.
- **UX:** clicking ▶ on a running block shows a top-bar timer (coffee-cup doodle) with pause and stop. Stopping prompts for a progress update. A personal insight appears after 5 tracked assignments: "You usually underestimate by ~30%".
- **Data:** `time_entries`. The sum per assignment pre-fills the hours prompt on submit.

### 9.4 Classmate pulse (P1 · M2)
- **Why:** the Cerca "mutuals" effect. Social proof motivates, and "11 classmates are stuck on this too" reduces anxiety.
- **UX:** the pulse chip (§6.4.8) on the card and page, plus a weekly "Your courses this week" mini-panel.
- **Privacy:** k ≥ 5 (§8.4).

### 9.5 Reserve-duty (miluim) mode (P1 · M3)
- **Why:** a large and important group at the Technion right now, with a very concrete pain.
- **UX:**
  1. Settings → "I'm on / returning from reserve duty" → enter the date range.
  2. A list of affected assignments (due within the range + 7 days), each with an **extension checklist**: "requested / granted / new date". A granted extension creates a personal override.
  3. **Catch-up auto-plan** over the 3 weeks after the return.
  4. Optional: a generated, polite extension-request email template per course (Hebrew), copied to the clipboard only. We never send it on the user's behalf.

### 9.6 Exam-period planner (P2 · M4)
- **Why:** exam periods (מועדי א׳/ב׳) are a second planning crunch after homework.
- **UX:** exam dates come from CheeseFork or SAP. "Plan study for exams" builds study blocks backwards from each exam, weighted by course credits (נקודות) and the user's chosen difficulty.

### 9.7 Partner finder (P2 · M3)
- **Why:** many students don't have a homework partner, especially in first year.
- **UX:** an opt-in per course: "Looking for a partner in 234114". A list of other opted-in students (name, year, a short note). Requests use **double opt-in** (both must accept, borrowed from Cerca's mutual likes) before names and contact details are exchanged.

### 9.8 Weekly review ritual (P2 · M3)
- **Why:** a habit loop. Sunday planning predicts a good week.
- **UX:** Sunday 08:00, an email or push: "YOUR WEEK" with 5 due, 9 h planned of about 21 h estimated → opens a "Plan your week" flow: unplanned items on the left, the week on the right, and auto-plan available.

### 9.9 Course hub pages (P2 · M3)
- **Why:** one place per course with all assignments, the semester's difficulty trend, and pinned clarifications.
- **UX:** `/app/c/:courseId` shows a header with the course color, an assignment timeline, an aggregate "hours per week" chart, and useful links (Moodle course, GR++ course, Panopto). Links only; we don't fetch from those services.

### 9.10 Companion browser extension (M4)
- **Why:** it covers what ICS can't. **WebWork sets** (via the Moodle LTI launch while the student is signed in), full Moodle assignment descriptions and attachments, **submission status** on Moodle, and **one-click token repair** when a Moodle export URL expires.
- **Security model:** the extension authenticates to **our API only**, with a device-bound, revocable token issued at `/app/settings/integrations/extension` (`POST /api/v1/extension-tokens`). It **pushes** normalized items to `POST /api/v1/ingest/extension`. It never sends cookies, passwords or raw pages, and it runs only on the user's own browser session.
- **Permissions:** host permissions limited to `moodle2*.technion.ac.il`, `webwork.technion.ac.il`, and our own domain.

### 9.11 PWA and offline (M3)
- An installable PWA (manifest + service worker). The agenda and the sidebar are cached for offline reads, and notes and status edits are queued. Web push on iOS 16.4+ requires the app to be installed to the Home Screen; onboarding explains this.

### 9.12 Later: a CheeseFork-compatible schedule builder
- Only if there is demand, and ideally in collaboration with CheeseFork's maintainer rather than in competition. The catalog data is already in the `courses` table.

### 9.13 Ideas considered and deferred
| Idea | Why deferred |
|---|---|
| Grades and GPA | Explicitly out of scope (D7) |
| Course-staff dashboards | Needs institutional buy-in; risk of looking like an official tool |
| AI "explain this assignment" | High risk of solution leakage, conflicts with P6 |
| Shared notes across a whole course | Slides into answer-sharing; insights cover the legitimate need |
| Native apps | The PWA covers most needs; revisit after M4 |

---

## 10. Technical architecture

### 10.1 Overview

```
                         ┌───────────────────────────────────────────────────────────┐
                         │                    Vercel (Next.js 16)                    │
 Browser (PWA)           │                                                           │
 ┌──────────────────┐    │  ┌───────────────┐   ┌─────────────────────────────────┐  │
 │ React client UI  │──▶ │  │ proxy.ts      │   │ Route Handlers  app/api/**      │  │
 │ (TanStack Query) │    │  │ (optimistic   │──▶│  /api/auth/*   /api/v1/*        │  │
 │                  │◀── │  │  redirects,   │   │  /api/cron/*   /api/webhooks/*  │  │
 │ NO Supabase SDK  │SSE │  │  sec headers) │   │  /feed/[token].ics              │  │
 │ NO secrets       │    │  └───────────────┘   └───────────────┬─────────────────┘  │
 └──────────────────┘    │                                      │ imports only       │
        ▲                │  ┌───────────────┐                   ▼                    │
        │ HTML shell     │  │ Server        │   ┌─────────────────────────────────┐  │
        └────────────────│──│ Components    │   │ server/  (import "server-only") │  │
                         │  │ (layout,i18n, │   │  services/ (business logic)     │  │
                         │  │  static only, │   │  repositories/ (DB access)      │  │
                         │  │  NO data)     │   │  integrations/ (Google, Moodle, │  │
                         │  └───────────────┘   │   GR++, CheeseFork, Resend,     │  │
                         │                      │   WebPush)                      │  │
                         │                      │  auth/ session/ rate-limit/     │  │
                         │                      └───────┬──────────────┬──────────┘  │
                         └──────────────────────────────┼──────────────┼─────────────┘
                                                        │              │
                         ┌──────────────────────────────▼───┐   ┌──────▼─────────────────────┐
                         │ Supabase                         │   │ External                   │
                         │  Postgres (RLS) · Auth · Vault   │   │  moodle2*.technion.ac.il   │
                         │  Realtime · pg_cron + pg_net ────┼──▶│  grades.cs.technion.ac.il  │
                         │  (cron → HTTPS → /api/cron/*)    │   │  files.cheesefork.cf       │
                         └──────────────────────────────────┘   │  Google Calendar API       │
                                                                │  Resend · Web Push         │
                                                                └────────────────────────────┘
```

### 10.2 The API-only data access rule (backend-for-frontend)

> **Hard rule:** only **Route Handlers under `app/api/**`** (and the public `app/feed/[token].ics/route.ts`) may talk to Supabase or any external backend. The browser calls **only our own `/api/*` endpoints**, authenticated with HttpOnly session cookies. Nothing else in the codebase may import the server data layer.

**What this means in practice**

| Layer | May do | May **not** do |
|---|---|---|
| **Client Components** (`"use client"`) | Call `/api/*` through the typed API client (`lib/api-client`) using TanStack Query; keep UI state | Import `@supabase/*`, `googleapis`, anything in `server/`, or read secrets. Open connections to any origin other than ours (CSP `connect-src 'self'`) |
| **Server Components** (pages, layouts) | Render the **static shell**: layout, i18n messages, theme, marketing pages, the `"use cache"` static catalog data loaded from bundled JSON | Query Supabase or call external APIs, or call our own Route Handlers over HTTP (the Next.js docs warn against this: an extra round trip, and it fails during prerender) |
| **Server Actions** | **Not used** for data (keeps one uniform, auditable API surface) | — |
| **`proxy.ts`** | Optimistic checks only: redirect `/app/*` → `/login` when there is no session cookie; set security headers; attach a request id | Validate sessions against Supabase, query data (the Next 16 docs say Proxy is for optimistic checks only) |
| **Route Handlers `app/api/**/route.ts`** | Authenticate, authorize, validate (Zod), rate-limit, call `server/services/*`, return DTOs | Contain business logic inline (handlers stay thin) |
| **`server/**`** (`import "server-only"`) | The only code that holds the Supabase clients, Vault access, Google, Moodle and GR++ fetchers, and Resend | Be imported from anything outside `app/api/**` or `app/feed/**` (enforced by ESLint, §12.3) |

**Why this approach**
- **One security boundary:** every byte of user data passes through code we control, so authentication, authorization, validation, rate limits, auditing and response shaping (e.g. stripping `author_id`) live in one place.
- **No backend keys or URLs in the browser:** the Supabase project URL and anon key are never shipped, so attackers can't query PostgREST directly even if an RLS policy has a bug.
- **Swappable backends:** the UI depends on our API contract, not on Supabase, so we could change the database, auth or queues later without touching the frontend.
- **Uniform client:** the extension (M4) and any future mobile app consume the same API.

**The trade-off we accept:** the app area is rendered client-side after a static shell, losing server-rendered data on first paint. This is acceptable because `/app` is a highly interactive, signed-in tool (calendar, drag-and-drop, editor) that needs client data fetching anyway, and the shell plus skeletons render instantly. Marketing pages stay fully static.

### 10.3 API design

- **Base:** `/api/v1/*` for the app API. `/api/auth/*` for the auth flow. `/api/cron/*` and `/api/webhooks/*` for machine callers.
- **Style:** resource-oriented REST plus JSON. `GET` is safe and cacheable per user (`Cache-Control: private, no-store` by default). Mutations use `POST`/`PATCH`/`PUT`/`DELETE`.
- **Contract:** every endpoint has a **Zod schema** for params, query, body and response in `shared/contracts/*`. Both the handler (validation) and the client (types and runtime parsing in dev) import it, so types are end-to-end without codegen.
- **Envelope:**
  - Success: `{ "data": …, "meta": { "requestId": "…", "partial"?: [...], "nextCursor"?: "…" } }`
  - Error: `{ "error": { "code": "version_conflict", "message": "…", "details"?: {…} }, "meta": { "requestId": "…" } }`
- **Status codes:** `200/201/204` · `400 invalid_request` · `401 unauthenticated` · `403 forbidden | verification_required | csrf` · `404 not_found` (also used for "exists but not yours") · `409 version_conflict` · `413 payload_too_large` · `422 validation_failed | host_not_allowed | …` · `429 rate_limited` · `500 internal` · `502 upstream_error` · `503 maintenance`.
- **Pagination:** cursor-based (`?cursor=&limit=`, limit ≤ 100).
- **Concurrency:** `ETag` / `If-Match` on state and notes (`version` integer).
- **Idempotency:** `Idempotency-Key` header on `POST` creates (work blocks, insights), stored for 24 h.
- **Versioning:** `/v1` in the path. Breaking changes require `/v2`, and both versions run in parallel for at least one semester.

**Standard handler pipeline** (a shared `route()` wrapper in `server/http/route.ts`):
```
request
  → requestId + structured logger
  → method / content-type / size check (JSON ≤ 256 KB unless overridden)
  → CSRF check (mutations): Origin/Sec-Fetch-Site must be same-origin + custom header X-CFPP: 1
  → session: read HttpOnly cookie → verify JWT → refresh if near expiry (rotating refresh cookie)
  → authorization: role / ownership / enrollment (service layer + RLS)
  → rate limit (per user + per IP, per route class)
  → Zod parse (params, query, body)
  → service call (server/services/*)
  → response DTO (Zod-validated in dev/test) → JSON envelope
  → error mapping (AppError → status/code; unknown → 500, logged to Sentry without PII)
```

**Endpoint catalog**
| Area | Endpoints |
|---|---|
| Auth | `GET /api/auth/login` · `GET /api/auth/callback` · `POST /api/auth/logout` |
| Me | `GET/PATCH/DELETE /api/v1/me` · `GET /api/v1/me/export` · `POST /api/v1/me/technion-verification` · `POST /api/v1/me/technion-verification/confirm` |
| Semesters and courses | `GET /api/v1/semesters` · `GET /api/v1/courses?semester&q` · `GET /api/v1/enrollments` · `PUT /api/v1/enrollments` |
| Feeds | `GET/POST /api/v1/feeds` · `POST /api/v1/feeds/validate` · `DELETE /api/v1/feeds/:id` · `POST /api/v1/feeds/:id/refresh` |
| Calendar | `GET /api/v1/calendar?from&to&layers` |
| Assignments | `GET /api/v1/assignments` · `GET /api/v1/assignments/:id` · `GET /api/v1/assignments/:id/activity` · `PATCH /api/v1/assignments/:id/state` · `GET/PUT /api/v1/assignments/:id/notes` · `GET /api/v1/assignments/:id/suggested-slots` · `POST /api/v1/assignments/:id/auto-plan` (M3) |
| Tasks | `GET/POST /api/v1/tasks` · `PATCH/DELETE /api/v1/tasks/:id` (+ the same state/notes sub-resources) |
| Work blocks | `POST /api/v1/work-blocks` · `PATCH/DELETE /api/v1/work-blocks/:id` |
| Community | `GET /api/v1/assignments/:id/community` · `POST /api/v1/assignments/:id/ratings` · `POST /api/v1/assignments/:id/insights` · `PATCH/DELETE /api/v1/insights/:id` · `POST /api/v1/insights/:id/vote` · `POST /api/v1/insights/:id/report` |
| Partners | `POST /api/v1/partner-invites` · `GET /api/v1/partner-invites/:token` · `POST …/:token/accept` · `POST …/:token/decline` · `DELETE /api/v1/partner-groups/:id/members/me` |
| Google | `GET /api/v1/integrations/google/connect` · `GET …/callback` · `GET …/calendars` · `PUT …/overlay` · `DELETE /api/v1/integrations/google` |
| ICS out | `POST /api/v1/ics-tokens` · `DELETE /api/v1/ics-tokens/:id` · `GET /feed/:token.ics` |
| Notifications | `GET /api/v1/notifications` · `POST /api/v1/notifications/read` · `GET/PUT /api/v1/notification-prefs` · `POST/DELETE /api/v1/push-subscriptions` |
| Realtime | `GET /api/v1/stream` (SSE) · `GET /api/v1/changes?since` |
| Extension (M4) | `POST /api/v1/extension-tokens` · `DELETE /api/v1/extension-tokens/:id` · `POST /api/v1/ingest/extension` |
| Admin | `GET /api/v1/admin/reports` · `POST /api/v1/admin/reports/:id/resolve` · `GET /api/v1/admin/feeds/health` · `GET/PUT /api/v1/admin/config` |
| Machine | `POST /api/cron/ingest` · `POST /api/cron/gcal-sync` · `POST /api/cron/notify` · `POST /api/cron/maintenance` · `POST /api/webhooks/google-calendar` |
| Health | `GET /api/health` (no auth; only `{ ok: true, version }`) |

### 10.4 Ingestion pipeline (feeds → assignments)

**Trigger:** **Supabase `pg_cron`** runs every minute and calls `net.http_post('https://<app>/api/cron/ingest', headers: { Authorization: 'Bearer ' || CRON_SECRET })`. This works on any Vercel plan. Vercel Cron is a secondary trigger. The route rejects any call without the secret (constant-time compare).

**Inside `/api/cron/ingest`** (each invocation is limited to about 50 s of work):
1. **Claim** a batch of due feeds atomically: `UPDATE feeds SET lease_until = now() + interval '2 min' WHERE id IN (SELECT id FROM feeds WHERE next_poll_at <= now() AND status IN ('ok','degraded') AND (lease_until IS NULL OR lease_until < now()) ORDER BY next_poll_at LIMIT 40 FOR UPDATE SKIP LOCKED) RETURNING …`.
2. **Course-level dedup:** for each `(semester, course, kind)` group, poll only **one healthy representative feed per course per cycle**, picked by round-robin over that course's healthy feeds. The other users' feeds in that course are polled at a much lower rate (every 6 h) to pick up **personal overrides** and to confirm their own health. This cuts load on Moodle by about 100× in large courses.
3. **Fetch:** decrypt the URL from Vault (`server/integrations/vault.ts` calls a `SECURITY DEFINER` RPC that is executable only by the service role). Then fetch with a 10 s timeout, a 2 MB cap, `If-None-Match`/`If-Modified-Since`, `User-Agent: CheeseforkPlusPlus/1.0 (+https://<domain>/bot)`, and the allow-listed host check after DNS resolution.
4. **Short-circuit:** if the SHA-256 of the body equals `feeds.last_hash`, only update `last_ok_at`.
5. **Parse** with the pure parsers in `server/ingest/parsers/*` (shared with tests), **normalize** into `NormalizedItem[]`, and **upsert** canonical assignments, overrides and course events in one transaction.
6. **Diff:** write `assignment_versions` and enqueue notifications.
7. **Schedule:** `next_poll_at` = now + 15 min if any assignment in that course is due within 72 h, otherwise 60 min, plus jitter of ±20%.
8. **Errors:**
   - `auth` (401/403/HTML login page/expired marker) → `consecutive_auth_failures++`; at 3 the feed becomes `broken` and the user is notified;
   - `network`/`5xx` → exponential backoff (2, 4, 8 … up to 120 min);
   - `parse` → the feed becomes `degraded`, an admin alert goes out with a redacted sample, and polling continues.
9. **Observability:** one `ingest_runs` row per batch (counts, durations, errors by class).

**Year rollover:** `semesters.moodle_host` is set per semester. When a fetch returns a redirect to a different `moodle2*` host, the run records `host_drift` and the admin dashboard alerts. Users get a "Moodle moved to moodle27, reconnect" flow with a deep link.

### 10.5 Authentication and session design

- **Provider:** Supabase Auth (Google). The OAuth dance is driven **entirely by Route Handlers** with `@supabase/ssr` on the server:
  - `/api/auth/login` creates the PKCE verifier in an HttpOnly cookie and redirects to the provider;
  - `/api/auth/callback` exchanges the code, then sets `cfpp_at` (access JWT, 1 h) and `cfpp_rt` (refresh, rotating) as `HttpOnly; Secure; SameSite=Lax; Path=/`.
- **Per-request Supabase client:** the route wrapper builds a **user-scoped Supabase client** with the user's JWT, so **Postgres RLS still applies** (defense in depth). The **service-role client** exists only in `server/db/admin.ts` and may be imported only by cron, webhook, ingestion and admin services. A lint rule enforces this.
- **Refresh:** when the access token is within 5 minutes of expiry, the route wrapper refreshes it and re-sets the cookies on the response.
- **Logout:** revokes the refresh token and clears the cookies.
- **Google Calendar** uses a **separate** incremental OAuth (our own Google client, `access_type=offline`). Its refresh token is stored in Vault and is never in a cookie.

### 10.6 Security controls

| Threat | Control |
|---|---|
| Credential theft | We **never** collect Technion passwords. Feed URLs, the GR++ password and Google refresh tokens are stored in **Supabase Vault** (encrypted at rest) and decrypted only in server code through a service-role RPC. Masked values are shown in the UI. |
| Direct database access from the browser | The browser has **no** Supabase URL or keys. CSP `connect-src 'self'`. RLS is still enabled on every table, with a `deny all` default and explicit policies. |
| CSRF | SameSite=Lax cookies + **Origin / `Sec-Fetch-Site: same-origin` check** + a required custom header `X-CFPP: 1` on every mutation (it can't be sent cross-site without CORS, and we send no CORS headers). |
| XSS | React escaping. Server-side sanitization of Moodle HTML and insight Markdown. **Strict CSP** with nonces (`script-src 'self' 'nonce-…' 'strict-dynamic'`), `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`. |
| SSRF via user-supplied feed URLs | A host allow-list per feed kind. DNS resolution with private/loopback/link-local IPs blocked. HTTPS only, no redirects to non-allowed hosts, 10 s timeout, 2 MB cap. |
| Broken object-level authorization | Every service method takes `actor` and checks ownership or enrollment. RLS is a second layer. Tests cover cross-user access for every endpoint (§12.6). |
| Data leaks in responses | Response DTOs are explicit, never `select *` passthrough. Anonymous posts strip `author_id` in the DTO mapper. |
| Abuse and scraping | Rate limits per user and IP. `429`s and bot protection (Vercel Firewall / BotID on auth routes). |
| Secrets in the repo | Environment variables only, `.env*` git-ignored, **gitleaks** in CI, quarterly secret rotation. |
| Cron or webhook spoofing | `CRON_SECRET` bearer token (constant-time compare). Google push channels are verified with `X-Goog-Channel-Token`. |
| Account takeover through invites | Invite tokens are hashed, single-use and expire after 7 days. Accepting requires being signed in. |
| Logging PII | Structured logs with an allow-list of fields. Feed URLs, tokens and emails are redacted. Sentry `beforeSend` scrubs them too. |

**Security headers** are set in `proxy.ts` / `next.config.ts`: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, mic, geolocation off), `Cross-Origin-Opener-Policy: same-origin`.

### 10.7 Frontend architecture

- **Rendering:** `app/(marketing)/*` is fully static. `app/(app)/app/*` server-renders the shell (layout, top bar, skeletons, i18n), and the client fetches data through `/api/v1/*`.
- **Data layer:** **TanStack Query** with query keys per resource (`['assignments', semester, filters]`). Optimistic mutations use rollback. SSE events invalidate or patch the cache.
- **API client:** `lib/api-client/` wraps `fetch` and handles:
  - `credentials: 'same-origin'`;
  - the `X-CFPP: 1` header;
  - JSON envelope parsing;
  - Zod response validation in development;
  - typed errors (`ApiError` with a code);
  - a 401 → redirect to `/login?next=`;
  - retry with backoff for idempotent requests only.
- **Calendar:** **FullCalendar v6** (`@fullcalendar/react`, `timegrid`, `daygrid`, `list`, `interaction`). External `Draggable` handles the sidebar cards. `direction: 'rtl'` and `locale: 'he'` are supported, and the theme comes from CSS variables. **Decision checkpoint at M1, week 1:** a 2-day spike checks RTL, custom event rendering, Tailwind theming and performance with 300 events. If it fails, the fallback is a custom time grid on **dnd-kit**. The outcome is recorded as ADR-0002.
- **Editor:** **Tiptap** (StarterKit, TaskList, Link, Placeholder, a math extension with KaTeX). Each paragraph uses `dir="auto"`. The JSON document is saved through the API.
- **i18n:** **next-intl** with message catalogs in `messages/{he,en}.json` and ICU plurals (Hebrew has dual forms). The locale comes from the profile cookie, without a URL segment. `<html lang dir>` is set in the root layout.
- **State:** server state lives only in TanStack Query. UI state (sidebar collapsed, view, filters) is a small Zustand store persisted to `localStorage`.
- **Next.js 16 specifics:** `cacheComponents: true` means pages default to dynamic rendering unless cached. Static catalog data uses `"use cache"` + `cacheTag('catalog')`. `reactCompiler: true` means no manual `useMemo`/`useCallback`. Use **`proxy.ts`** (the `middleware` convention is deprecated). Typed `PageProps`/`LayoutProps`. **Before writing any Next API, read the matching guide in `node_modules/next/dist/docs/`** (AGENTS.md).

### 10.8 Background jobs

| Job | Trigger | Route | Cadence |
|---|---|---|---|
| Feed ingestion | pg_cron → pg_net | `POST /api/cron/ingest` | Every minute (batches) |
| Google sync | pg_cron + Google push webhook | `POST /api/cron/gcal-sync`, `POST /api/webhooks/google-calendar` | Every 10 min + on push |
| Google channel renewal | pg_cron | `POST /api/cron/gcal-sync?renew=1` | Daily |
| Notifications | pg_cron | `POST /api/cron/notify` | Every minute |
| Digests | pg_cron | `POST /api/cron/notify?digest=daily|weekly` | 08:00 Asia/Jerusalem |
| Stats refresh | DB trigger (debounced) + pg_cron | `POST /api/cron/maintenance?task=stats` | Every 5 min |
| Catalog import | GitHub Action (weekly) / manual | `POST /api/cron/maintenance?task=catalog` | Weekly in-semester |
| Cleanup (expired invites, OTPs, idempotency keys, soft-deleted data) | pg_cron | `POST /api/cron/maintenance?task=cleanup` | Daily |

Every cron route is idempotent, uses leases (`FOR UPDATE SKIP LOCKED`), and records a run row.

### 10.9 Third-party services

| Service | Use | Notes |
|---|---|---|
| Vercel | Hosting, preview deployments, Firewall/BotID, Analytics | Fluid compute; region `fra1`, close to the Supabase EU region |
| Supabase | Postgres, Auth, Vault, Realtime, pg_cron, pg_net | EU (Frankfurt) region |
| Google Cloud | OAuth client, Calendar API | Needs OAuth verification for the calendar scopes |
| Resend | Transactional email and digests | Our own domain, with SPF/DKIM/DMARC |
| Web Push (VAPID) | Push notifications | Keys in env |
| Upstash Redis (optional) | Rate limiting | Or a Postgres-based limiter in M0–M1 |
| Sentry | Errors and performance | PII scrubbing |
| PostHog (US) | Product analytics | Server-side capture through the API; no third-party script on app pages |

---

## 11. Data model

Postgres in Supabase. All tables live in the `public` schema with **RLS enabled and no default access**. (Table order below is grouped for reading; migrations create them in dependency order.) Timestamps are `timestamptz`, and IDs are `uuid` (`gen_random_uuid()`) unless noted. The DDL below is the logical design; the real migrations live in `supabase/migrations/`.

### 11.1 Entity-relationship overview

```
profiles 1─* enrollments *─1 courses *─1 semesters
profiles 1─* feeds (secret in vault)
courses  1─* assignments 1─* assignment_versions
assignments 1─* user_assignment_overrides *─1 profiles
assignments 1─* assignment_states ─(owner: profile XOR partner_group)
partner_groups 1─* partner_members *─1 profiles
profiles 1─* work_blocks *─1 (assignment | custom_task)
profiles 1─* custom_tasks
assignments 1─* ratings, insights 1─* insight_votes, reports
profiles 1─* notifications, push_subscriptions, ics_out_tokens, google_integrations
calendar_events (lessons/exams from CheeseFork / ICS) *─1 courses
```

### 11.2 Tables

```sql
-- Enums
create type assignment_status as enum ('not_started','stuck','in_progress','final_touches','submitted');
create type feed_kind        as enum ('moodle','grpp','cheesefork','ics','extension');
create type feed_status      as enum ('ok','degraded','broken','expired','disabled');
create type assignment_source as enum ('moodle','grpp','webwork','manual');
create type insight_tag      as enum ('tip','pitfall','resource','clarification','errata');
create type user_role        as enum ('user','verified','moderator','admin');

-- Identity
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  avatar_url text,
  locale text not null default 'he' check (locale in ('he','en')),
  grammatical_gender text check (grammatical_gender in ('m','f','plural')),
  theme text not null default 'system',
  role user_role not null default 'user',
  technion_email text unique,
  technion_verified_at timestamptz,
  current_semester text references semesters(code),
  prefs jsonb not null default '{}',          -- planning prefs, quiet hours, shabbat mode, anonymity default
  integrity_ack_at timestamptz,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Catalog
create table semesters (
  code text primary key check (code ~ '^\d{4}0[0-2]$'),   -- YYYYSS (00 winter, 01 spring, 02 summer)
  name_he text not null, name_en text not null,
  starts_on date not null, ends_on date not null,
  moodle_host text not null,                    -- e.g. moodle26.technion.ac.il
  catalog_version text
);
create table courses (
  id uuid primary key default gen_random_uuid(),
  semester text not null references semesters(code),
  number text not null,                          -- 6-digit display form e.g. '234114'
  sap_number text,                               -- 8-digit form when available
  name_he text not null, name_en text,
  faculty text, credits numeric(3,1),
  color_index smallint not null,                 -- 0..11 default palette slot
  unique (semester, number)
);
create table enrollments (
  user_id uuid references profiles on delete cascade,
  course_id uuid references courses on delete cascade,
  source text not null,                          -- 'moodle'|'cheesefork'|'grpp'|'manual'
  color_override smallint,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

-- Feeds (secrets only in Vault)
create table feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  kind feed_kind not null,
  semester text references semesters(code),
  secret_id uuid not null,                       -- vault.secrets.id; URL/password never stored here
  display_mask text not null,                    -- 'moodle26 · user 12345 · ••••a91f'
  status feed_status not null default 'ok',
  last_ok_at timestamptz, last_error_at timestamptz, last_error_class text,
  consecutive_auth_failures int not null default 0,
  last_hash text, etag text, last_modified text,
  next_poll_at timestamptz not null default now(),
  lease_until timestamptz,
  created_at timestamptz not null default now()
);
create index on feeds (next_poll_at) where status in ('ok','degraded');

-- Canonical assignments (shared per course)
create table assignments (
  id uuid primary key default gen_random_uuid(),
  semester text not null references semesters(code),
  course_id uuid not null references courses,
  source assignment_source not null,
  external_id text,                              -- moodle event id / 'HW3' / webwork set name
  title text not null,
  description_html text,                         -- sanitized
  url text,
  opens_at timestamptz,
  due_at timestamptz not null,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (semester, course_id, source, external_id)
);
create index on assignments (course_id, due_at) where removed_at is null;

create table assignment_versions (
  id bigint generated always as identity primary key,
  assignment_id uuid not null references assignments on delete cascade,
  field text not null, old_value text, new_value text,
  detected_at timestamptz not null default now(),
  source_feed_id uuid references feeds on delete set null
);

create table user_assignment_overrides (
  user_id uuid references profiles on delete cascade,
  assignment_id uuid references assignments on delete cascade,
  due_at timestamptz not null,
  origin text not null,                          -- 'feed' | 'manual' | 'miluim'
  primary key (user_id, assignment_id)
);

-- Partners
create table partner_groups (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('assignment','course')),
  assignment_id uuid references assignments, course_id uuid references courses,
  created_by uuid not null references profiles,
  created_at timestamptz not null default now()
);
create table partner_members (
  group_id uuid references partner_groups on delete cascade,
  user_id uuid references profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table partner_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  inviter_id uuid not null references profiles on delete cascade,
  group_id uuid references partner_groups on delete cascade,
  assignment_id uuid references assignments, course_id uuid references courses,
  email text, expires_at timestamptz not null, used_at timestamptz
);

-- Per-user (or per-group) working state
create table assignment_states (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references assignments on delete cascade,
  task_id uuid references custom_tasks on delete cascade,
  owner_user_id uuid references profiles on delete cascade,
  owner_group_id uuid references partner_groups on delete cascade,
  status assignment_status not null default 'not_started',
  status_source text not null default 'manual',  -- 'manual' | 'auto_grpp' | 'auto_extension'
  manual_override boolean not null default false,
  progress smallint not null default 0 check (progress between 0 and 100),
  notes jsonb,                                   -- Tiptap doc, <= 200KB (checked in API)
  version int not null default 1,
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  check (num_nonnulls(assignment_id, task_id) = 1),
  check (num_nonnulls(owner_user_id, owner_group_id) = 1)
);
create unique index on assignment_states (assignment_id, owner_user_id) where owner_user_id is not null;
create unique index on assignment_states (assignment_id, owner_group_id) where owner_group_id is not null;
create unique index on assignment_states (task_id) where task_id is not null;

create table personal_estimates (               -- per user even inside a group
  user_id uuid references profiles on delete cascade,
  assignment_id uuid references assignments on delete cascade,
  hours numeric(4,1) check (hours between 0.5 and 100),
  primary key (user_id, assignment_id)
);

create table custom_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  course_id uuid references courses,
  title text not null check (char_length(title) <= 200),
  due_at timestamptz, estimate_hours numeric(4,1),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table work_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  assignment_id uuid references assignments on delete cascade,
  task_id uuid references custom_tasks on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null,
  note text,
  gcal_event_id text, sync_state text not null default 'pending', -- pending|synced|error|deleted_remote
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '8 hours'),
  check (num_nonnulls(assignment_id, task_id) = 1)
);
create index on work_blocks (user_id, starts_at);

-- Calendar layers
create table calendar_events (                   -- lessons / exams / generic ICS events (per user)
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  feed_id uuid references feeds on delete cascade,
  course_id uuid references courses,
  kind text not null,                            -- lesson|exam|course_event|external
  uid text not null, title text not null, location text,
  starts_at timestamptz not null, ends_at timestamptz not null,
  unique (feed_id, uid, starts_at)
);
create table google_integrations (
  user_id uuid primary key references profiles on delete cascade,
  google_sub text not null, refresh_secret_id uuid not null,   -- vault
  write_calendar_id text, overlay_calendar_ids text[] not null default '{}',
  sync_tokens jsonb not null default '{}', channels jsonb not null default '{}',
  status text not null default 'ok', connected_at timestamptz not null default now()
);
create table ics_out_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  token_hash text not null unique, include_lessons boolean not null default false,
  created_at timestamptz not null default now(), revoked_at timestamptz
);

-- Community
create table ratings (
  user_id uuid references profiles on delete cascade,
  assignment_id uuid references assignments on delete cascade,
  difficulty smallint check (difficulty between 1 and 5),
  hours numeric(4,1) check (hours between 0.5 and 60),
  created_at timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
create table insights (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments on delete cascade,
  author_id uuid not null references profiles on delete cascade,
  is_anonymous boolean not null,
  anon_seed text not null,                       -- random per post → doodle avatar
  tag insight_tag not null,
  body text not null check (char_length(body) <= 1000),
  needs_review boolean not null default false,
  hidden_at timestamptz, hidden_reason text,
  up int not null default 0, down int not null default 0,
  created_at timestamptz not null default now(), edited_at timestamptz, deleted_at timestamptz
);
create table insight_votes (
  insight_id uuid references insights on delete cascade,
  user_id uuid references profiles on delete cascade,
  value smallint not null check (value in (-1,1)),
  primary key (insight_id, user_id)
);
create table reports (
  id uuid primary key default gen_random_uuid(),
  insight_id uuid not null references insights on delete cascade,
  reporter_id uuid not null references profiles on delete cascade,
  reason text not null check (reason in ('solution','wrong','offensive','spam','other')),
  note text, status text not null default 'open',
  resolved_by uuid references profiles, resolved_at timestamptz,
  unique (insight_id, reporter_id)
);
create table assignment_stats (                  -- refreshed aggregates (k-anonymity enforced in fn)
  assignment_id uuid primary key references assignments on delete cascade,
  raters int, difficulty_mean numeric(3,2), difficulty_hist int[],
  hours_median numeric(4,1), hours_p25 numeric(4,1), hours_p75 numeric(4,1),
  users_with_state int, started int, submitted int, stuck int,
  refreshed_at timestamptz not null default now()
);

-- Notifications & ops
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  kind text not null, payload jsonb not null,
  channel_state jsonb not null default '{}',    -- {push:'sent', email:'queued'}
  created_at timestamptz not null default now(), read_at timestamptz
);
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null,
  user_agent text, created_at timestamptz not null default now()
);
create table technion_otps (
  user_id uuid primary key references profiles on delete cascade,
  email text not null, code_hash text not null, attempts smallint not null default 0,
  expires_at timestamptz not null
);
create table idempotency_keys (key text primary key, user_id uuid, response jsonb, created_at timestamptz default now());
create table ingest_runs (id bigint generated always as identity primary key, started_at timestamptz, finished_at timestamptz,
  feeds_claimed int, feeds_ok int, feeds_failed int, items_upserted int, errors jsonb);
create table audit_log (id bigint generated always as identity primary key, actor_id uuid, action text not null,
  target_type text, target_id text, reason text, meta jsonb, created_at timestamptz not null default now());
create table app_config (key text primary key, value jsonb not null, updated_at timestamptz default now());
-- M3+: time_entries, miluim_periods, partner_finder_listings
```

### 11.3 Row-level security (defense in depth)

The API layer authorizes every request first, and RLS is the **second** line. API requests use a **user-scoped** client (the user's JWT, so `auth.uid()` is set).

| Table | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| `profiles` | own row only | own row (role/verified columns: **service only**) |
| `semesters`, `courses` | any authenticated user | service only |
| `enrollments` | own | own |
| `feeds` | own (no secret column exists) | own insert/delete; status fields service only |
| `assignments` | `exists(enrollment for course)` | service only (ingestion) |
| `assignment_versions` | via assignment visibility | service only |
| `user_assignment_overrides` | own | own (manual) / service (feed) |
| `assignment_states` | `owner_user_id = auth.uid()` **or** member of `owner_group_id` | same predicate |
| `work_blocks`, `custom_tasks`, `personal_estimates` | own | own |
| `ratings` | **none** directly (only via the `assignment_pulse()` definer function) | own, if verified and enrolled |
| `insights` | **none** directly. Read through the `insights_public` view, which nulls `author_id` when `is_anonymous` and filters `hidden_at`/`deleted_at` and enrollment | insert if verified and enrolled; update/delete own |
| `insight_votes`, `reports` | own | own |
| `notifications`, `push_subscriptions`, `ics_out_tokens`, `google_integrations` | own (no secret columns) | own / service |
| `technion_otps`, `idempotency_keys`, `ingest_runs`, `audit_log`, `app_config` | service only (admins via admin API) | service only |

**`SECURITY DEFINER` functions** (owned by a restricted role, `search_path` pinned):
- `assignment_pulse(assignment_id)`: returns aggregates, or NULL below k.
- `vault_read_feed_secret(feed_id)`: executable only by `service_role`.
- `claim_due_feeds(limit)`: lease-based claim for ingestion.
- `accept_partner_invite(token_hash)`: an atomic group join.

### 11.4 Data lifecycle and retention

| Data | Retention |
|---|---|
| Feed secrets | Until the feed is disconnected or the account deleted (Vault secret destroyed) |
| Assignments, versions | Kept per semester (shared, not personal data) |
| States, notes, blocks, tasks | Until the user deletes them or the account. Past semesters are read-only. |
| Insights | Until deleted. On account deletion, kept as anonymous only if the user opted in. |
| Ratings | Personal rows are deleted on account deletion. Aggregates persist. |
| Notifications | 90 days |
| Logs, ingest runs | 30 days |
| Audit log | 2 years |

---

## 12. Developer experience (DX)

### 12.1 File structure

The structure enforces the **API-only rule** (§10.2) physically:
- `server/` holds everything that touches Supabase or external services, and is importable only from `app/api/**` and `app/feed/**`.
- `shared/` holds isomorphic types and Zod contracts.
- `lib/` holds client-safe utilities.
- `components/` holds UI only.

```
cheesefork_plus_plus/
├─ app/
│  ├─ layout.tsx                          # root: <html lang dir>, fonts (Rubik/Inter/Heebo/Geist Mono), theme script
│  ├─ globals.css                         # Tailwind v4 + @theme inline tokens (§6.4)
│  ├─ (marketing)/
│  │  ├─ page.tsx                         # landing (static)
│  │  ├─ privacy/page.tsx
│  │  ├─ terms/page.tsx
│  │  └─ integrity/page.tsx
│  ├─ (auth)/
│  │  └─ login/page.tsx                   # "Start with Google" → /api/auth/login
│  ├─ (app)/
│  │  └─ app/
│  │     ├─ layout.tsx                    # AppShell (static shell) + <Providers> (QueryClient, i18n, theme)
│  │     ├─ page.tsx                      # calendar + sidebar (client islands)
│  │     ├─ @peek/
│  │     │  ├─ default.tsx
│  │     │  └─ (.)a/[assignmentId]/page.tsx   # intercepted peek
│  │     ├─ a/[assignmentId]/page.tsx     # full assignment page
│  │     ├─ t/[taskId]/page.tsx
│  │     ├─ c/[courseId]/page.tsx         # course hub (P2)
│  │     ├─ onboarding/[step]/page.tsx
│  │     ├─ invite/[token]/page.tsx
│  │     └─ settings/
│  │        ├─ layout.tsx
│  │        ├─ account/page.tsx
│  │        ├─ feeds/page.tsx
│  │        ├─ calendars/page.tsx
│  │        ├─ notifications/page.tsx
│  │        └─ privacy/page.tsx
│  ├─ (admin)/
│  │  └─ admin/
│  │     ├─ moderation/page.tsx
│  │     └─ feeds/page.tsx
│  ├─ feed/
│  │  └─ [token]/route.ts                 # public ICS out (token-auth) — may import server/
│  └─ api/                                # ◀── the ONLY place allowed to import server/
│     ├─ health/route.ts
│     ├─ auth/
│     │  ├─ login/route.ts
│     │  ├─ callback/route.ts
│     │  └─ logout/route.ts
│     ├─ v1/
│     │  ├─ me/
│     │  │  ├─ route.ts                   # GET/PATCH/DELETE
│     │  │  ├─ export/route.ts
│     │  │  └─ technion-verification/{route.ts,confirm/route.ts}
│     │  ├─ semesters/route.ts
│     │  ├─ courses/route.ts
│     │  ├─ enrollments/route.ts
│     │  ├─ feeds/
│     │  │  ├─ route.ts
│     │  │  ├─ validate/route.ts
│     │  │  └─ [id]/{route.ts,refresh/route.ts}
│     │  ├─ calendar/route.ts
│     │  ├─ assignments/
│     │  │  ├─ route.ts
│     │  │  └─ [id]/
│     │  │     ├─ route.ts
│     │  │     ├─ state/route.ts
│     │  │     ├─ notes/route.ts
│     │  │     ├─ activity/route.ts
│     │  │     ├─ suggested-slots/route.ts
│     │  │     ├─ auto-plan/route.ts
│     │  │     ├─ community/route.ts
│     │  │     ├─ ratings/route.ts
│     │  │     └─ insights/route.ts
│     │  ├─ insights/[id]/{route.ts,vote/route.ts,report/route.ts}
│     │  ├─ tasks/{route.ts,[id]/route.ts}
│     │  ├─ work-blocks/{route.ts,[id]/route.ts}
│     │  ├─ partner-invites/{route.ts,[token]/{route.ts,accept/route.ts,decline/route.ts}}
│     │  ├─ partner-groups/[id]/members/me/route.ts
│     │  ├─ integrations/google/{connect,callback,calendars,overlay}/route.ts
│     │  ├─ ics-tokens/{route.ts,[id]/route.ts}
│     │  ├─ notifications/{route.ts,read/route.ts}
│     │  ├─ notification-prefs/route.ts
│     │  ├─ push-subscriptions/{route.ts,[id]/route.ts}
│     │  ├─ stream/route.ts               # SSE
│     │  ├─ changes/route.ts
│     │  ├─ extension-tokens/{route.ts,[id]/route.ts}     # M4
│     │  ├─ ingest/extension/route.ts                     # M4
│     │  └─ admin/{reports,feeds/health,config}/…
│     ├─ cron/{ingest,gcal-sync,notify,maintenance}/route.ts
│     └─ webhooks/google-calendar/route.ts
│
├─ server/                                # import "server-only" in every entry file
│  ├─ http/
│  │  ├─ route.ts                         # route() wrapper: pipeline of §10.3
│  │  ├─ errors.ts                        # AppError, codes → HTTP status
│  │  ├─ csrf.ts
│  │  ├─ rate-limit.ts
│  │  └─ respond.ts                       # envelope helpers
│  ├─ auth/
│  │  ├─ session.ts                       # cookie read/refresh/set; getActor()
│  │  ├─ oauth.ts                         # Supabase PKCE flow
│  │  └─ authorize.ts                     # requireRole, requireEnrollment, requireOwner
│  ├─ db/
│  │  ├─ user-client.ts                   # Supabase client bound to user JWT (RLS on)
│  │  ├─ admin.ts                         # service-role client (cron/admin/ingest only — lint-guarded)
│  │  └─ database.types.ts                # generated: supabase gen types
│  ├─ repositories/                       # thin typed queries per aggregate
│  │  ├─ assignments.repo.ts
│  │  ├─ states.repo.ts
│  │  ├─ feeds.repo.ts
│  │  ├─ work-blocks.repo.ts
│  │  ├─ insights.repo.ts
│  │  └─ …
│  ├─ services/                           # business logic, framework-agnostic
│  │  ├─ assignments.service.ts           # list/sidebar/today's-focus/state coupling
│  │  ├─ planning.service.ts              # suggested slots, auto-plan
│  │  ├─ feeds.service.ts                 # validate/connect/disconnect
│  │  ├─ community.service.ts             # ratings, insights, k-anon, DTO stripping
│  │  ├─ partners.service.ts
│  │  ├─ notifications.service.ts
│  │  ├─ calendar.service.ts              # merged calendar layers
│  │  ├─ realtime.service.ts              # Supabase Realtime → per-user SSE fan-out
│  │  └─ account.service.ts               # export/delete
│  ├─ ingest/
│  │  ├─ run.ts                           # claim → fetch → parse → upsert → diff
│  │  ├─ fetcher.ts                       # SSRF-safe fetch (allow-list, DNS check, limits)
│  │  ├─ parsers/
│  │  │  ├─ ics.ts                        # RFC 5545 unfold/unescape/VEVENT/RRULE
│  │  │  ├─ moodle.ts
│  │  │  ├─ grpp.ts
│  │  │  ├─ cheesefork.ts
│  │  │  └─ webwork.ts                    # M4 (extension payload)
│  │  ├─ normalize.ts
│  │  └─ diff.ts
│  ├─ integrations/
│  │  ├─ vault.ts
│  │  ├─ google-calendar.ts
│  │  ├─ resend.ts
│  │  ├─ web-push.ts
│  │  └─ catalog-importer.ts              # technion-sap-info-fetcher JSON → courses
│  ├─ security/
│  │  ├─ sanitize.ts                      # Moodle HTML + insight markdown
│  │  ├─ tokens.ts                        # random tokens + SHA-256 hashing
│  │  └─ integrity-heuristics.ts
│  └─ observability/
│     ├─ logger.ts                        # structured, redacting
│     └─ sentry.ts
│
├─ shared/                                # isomorphic (safe for client AND server)
│  ├─ contracts/                          # Zod schemas = the API contract
│  │  ├─ common.ts                        # envelope, error codes, pagination
│  │  ├─ assignments.ts
│  │  ├─ work-blocks.ts
│  │  ├─ community.ts
│  │  ├─ feeds.ts
│  │  └─ …
│  ├─ domain/
│  │  ├─ status.ts                        # enum, groups, coupling rules (pure)
│  │  ├─ semester.ts                      # YYYYSS helpers
│  │  └─ time.ts                          # Asia/Jerusalem helpers, week starts Sunday
│  └─ constants.ts
│
├─ lib/                                   # client-side utilities (no secrets, no server/)
│  ├─ api-client/
│  │  ├─ fetcher.ts                       # same-origin fetch + X-CFPP header + envelope parse
│  │  ├─ endpoints.ts                     # typed functions per endpoint using shared/contracts
│  │  └─ queries.ts                       # TanStack Query hooks + keys + optimistic updates
│  ├─ realtime/use-stream.ts              # SSE client with Last-Event-ID + backoff
│  ├─ i18n/{config.ts,request.ts}
│  ├─ dnd/                                # FullCalendar Draggable bridge
│  └─ utils/{cn.ts,format.ts,bidi.ts}
│
├─ components/
│  ├─ ui/                                 # primitives: Button, RoundButton, Pill, InkTag, Chip, Popover, Dialog, Toast, Skeleton, DashedSlot…
│  ├─ shell/                              # AppShell, TopBar, CommandPalette, SemesterPicker
│  ├─ sidebar/                            # Sidebar, TodaysFocus, CourseGroup, AssignmentCard, FilterBar, FeedHealthBanner
│  ├─ calendar/                           # CalendarView, EventChip, DragGhost, SchedulePopover, WorkloadStrip
│  ├─ assignment/                         # AssignmentHeader, PropertyRow, StatusPill, StatusMenu, ProgressRing, NotesEditor, PartnerPanel, PulseChip
│  ├─ community/                          # DifficultyMeter, HoursHistogram, InsightCard, InsightComposer, ReportDialog, IntegrityChecklist
│  ├─ onboarding/                         # OnboardingStepper, MoodleConnectCard, …
│  ├─ settings/
│  └─ doodles/                            # monoline SVG components (currentColor)
│
├─ messages/{he.json,en.json}
├─ public/{paper-noise.png,manifest.webmanifest,icons/,sw.js}
├─ proxy.ts                               # optimistic auth redirect + security headers + request id
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/                         # timestamped SQL (tables, RLS, functions, cron)
│  ├─ seed.sql                            # semesters, sample courses, fake users
│  └─ tests/                              # pgTAP RLS tests
├─ tests/
│  ├─ unit/                               # Vitest: parsers, domain, services (with fakes)
│  ├─ api/                                # Vitest: route handlers against local Supabase
│  ├─ e2e/                                # Playwright: flows, RTL/LTR, light/dark, axe
│  └─ fixtures/ics/                       # anonymized Moodle/GR++/CheeseFork samples
├─ dev/
│  └─ fixture-server/                     # serves fixtures/ics over HTTP for local feeds
├─ docs/
│  ├─ PRD.md                              # this document
│  ├─ ARCHITECTURE.md
│  ├─ API.md                              # generated from shared/contracts
│  ├─ ingestion.md
│  └─ adr/
│     ├─ 0001-api-only-data-access.md
│     ├─ 0002-calendar-library.md
│     └─ 0003-ingestion-trigger.md
├─ .github/workflows/{ci.yml,e2e.yml,catalog-import.yml}
├─ .env.example
├─ eslint.config.mjs                      # + boundary rules (§12.3)
├─ next.config.ts
├─ AGENTS.md · CLAUDE.md
└─ package.json
```

### 12.2 Request lifecycle example: drag a card to Tuesday 16:00

```
components/calendar/CalendarView (client)
  └─ useCreateWorkBlock()  (lib/api-client/queries.ts; optimistic insert into cache)
       └─ POST /api/v1/work-blocks  {assignmentId, startsAt, endsAt}
            headers: Cookie (HttpOnly session), X-CFPP: 1, Idempotency-Key
app/api/v1/work-blocks/route.ts
  └─ export const POST = route({ body: CreateWorkBlock, rateLimit: 'write' }, async ({ actor, body }) =>
        planningService.createBlock(actor, body))
server/services/planning.service.ts
  ├─ authorize: actor enrolled in assignment.course (repo + RLS)
  ├─ validate: duration, snap 15m
  ├─ workBlocksRepo.insert(...)            (user-scoped Supabase client)
  └─ enqueue gcal push (row sync_state='pending'); /api/cron/gcal-sync picks it up
Response 201 {data: WorkBlockDTO}
  └─ client replaces optimistic item; SSE later sends sync_state='synced' → sync dot turns green
```

### 12.3 Boundary enforcement (so the rule can't erode)

1. **`import "server-only"`** at the top of every `server/**` entry module. Importing it from a Client Component fails the build.
2. **ESLint `no-restricted-imports` / `import/no-restricted-paths`** zones:
   - `server/**` may be imported **only** from `app/api/**` and `app/feed/**`;
   - `@supabase/*`, `googleapis`, `resend` and `web-push` may be imported **only** inside `server/**`;
   - `server/db/admin.ts` may be imported only from `server/ingest/**`, `server/services/admin*`, and the `app/api/cron/**` / `app/api/webhooks/**` routes;
   - `components/**` and `lib/**` may not import `server/**`.
3. **No `NEXT_PUBLIC_SUPABASE_*`** variables exist. A CI step fails if any `NEXT_PUBLIC_*` variable other than an allow-list (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`) is defined.
4. **Bundle scan in CI:** after `next build`, grep `.next/static` for `supabase.co`, `service_role`, `sk_`, and `eyJ` (JWT prefix). Any match fails the build.
5. **CSP `connect-src 'self'`** in production makes any accidental direct call fail loudly in the browser.
6. **ADR-0001** records the rule and its rationale so future contributors understand it.

### 12.4 Local development

```bash
# one-time
npm install
npx supabase start                 # local Postgres/Auth/Vault/Realtime in Docker
cp .env.example .env.local         # fill Google OAuth test client + local Supabase keys (server-side vars only)
npm run db:reset                   # apply migrations + seed
npm run db:types                   # supabase gen types typescript --local > server/db/database.types.ts

# daily
npm run dev                        # Next.js (Turbopack) on :3000
npm run fixtures                   # serves tests/fixtures/ics on :4010 (fake Moodle/GR++/CheeseFork)
npm run cron:local                 # loops POST /api/cron/{ingest,notify} every 30s with CRON_SECRET
```

- **Fixture feeds:** in development the feed allow-list includes `localhost:4010`, so onboarding works with fake Moodle, GR++ and CheeseFork URLs and no Technion credentials. Fixture files can be edited live, which makes it easy to test deadline moves.
- **Dev login:** `/api/auth/dev-login?as=noa|amit|john|admin` exists **only** when `NODE_ENV=development` **and** `ALLOW_DEV_LOGIN=1`. The build fails if the flag is set in production.
- **UI playground:** `/dev/ui` (development only) renders every component in every state, in both themes and both directions.

### 12.5 Conventions

| Area | Convention |
|---|---|
| Language | TypeScript `strict`, `noUncheckedIndexedAccess`. No `any` (lint error). |
| Validation | Zod at every boundary: request (handler), external data (parsers), env (`server/env.ts`, parsed at boot). |
| Errors | Services throw `AppError(code, details)`. The route wrapper maps it to a status. Never return raw database errors. |
| Data access | Repositories are the only callers of the Supabase client. Explicit column lists (no `select('*')`). |
| DTOs | Each endpoint returns a DTO defined in `shared/contracts`. Database rows never reach the client unshaped. |
| React | Server Components by default, with `"use client"` only on interactive islands. No manual `useMemo`/`useCallback`/`memo` (React Compiler). |
| Styling | Tailwind v4 utilities from tokens only (`bg-surface`, `text-ink`, `rounded-card`). **Logical properties only** (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`). Lint bans `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`. |
| i18n | Every visible string goes through `next-intl`. A missing key fails CI. Hebrew copy is reviewed by a native speaker. |
| Naming | Files in `kebab-case`, components in `PascalCase`, services as `noun.service.ts`, repositories as `noun.repo.ts`, contracts as `noun.ts`. |
| Commits | Conventional Commits (`feat:`, `fix:`, `chore:` …). One PR per feature, kept small. |
| Migrations | Forward-only, timestamped, reviewed. Every new table must ship with RLS and a pgTAP test in the same PR. |
| Feature flags | `app_config.flags` read through `server/services/flags.ts` and exposed through `GET /api/v1/me` (`flags`). |

### 12.6 Testing strategy

| Layer | Tool | What | Gate |
|---|---|---|---|
| Parsers | Vitest | Golden ICS fixtures per source (folded lines, Hebrew, TZID, DST, RRULE/EXDATE, quiz pairs, `.PHW`, expiry marker, HTML login page) | 100% of fixtures pass |
| Domain | Vitest | Status coupling, Today's focus ranking, suggested slots, k-anonymity rules, semester helpers | ≥ 90% branch coverage |
| Services | Vitest + local Supabase | Authorization paths (owner / non-owner / partner / non-enrolled), DTO stripping of `author_id`, idempotency, `version_conflict` | Required |
| API | Vitest calling route handlers | Status codes, envelopes, CSRF rejection (missing `X-CFPP`, cross-origin `Origin`), rate limits, **cross-user access matrix** for every endpoint | Required |
| RLS | pgTAP (`supabase test db`) | Each table × role × operation | Required |
| E2E | Playwright | Onboarding with fixture feeds, drag-to-schedule + undo, status/progress, partner live update, insight post/report, feed-broken banner | Required on PR (preview) |
| Visual | Playwright screenshots | Key screens × {he/RTL, en/LTR} × {light, dark} | Reviewed diffs |
| Accessibility | `@axe-core/playwright` | All main screens; keyboard drag alternative | Zero serious violations |
| Contrast | Script over the tokens | All text/background token pairs, course palette, both themes | Fails under the thresholds |
| Security | gitleaks, `npm audit`, bundle secret scan, CSP check | — | Required |
| Load | k6 (pre-launch) | `/api/v1/assignments`, `/calendar`, ingestion with 20k feeds | p95 targets (§13) |

### 12.7 CI/CD

- **`ci.yml` (every PR):** install → lint (with boundary rules) → typecheck → unit → `supabase start` + migrations + pgTAP → API tests → `next build` → bundle scan → gitleaks.
- **`e2e.yml`:** runs Playwright and axe against the Vercel **preview deployment**, using a **Supabase branch** database created per PR with seed data and the fixture feeds.
- **Deploy:** merge to `main` → Vercel production. Migrations go out through `supabase db push` in a protected workflow **before** the app deploy (backward-compatible migrations only, expand → migrate → contract).
- **`catalog-import.yml`:** a weekly job fetches the SAP fetcher JSON, validates it, and calls `POST /api/cron/maintenance?task=catalog` with the secret.

### 12.8 Observability

- **Logs:** JSON lines with `requestId`, `route`, `actorId` (hashed), `status`, `durationMs`, `errorCode`. Secret fields are redacted at the logger.
- **Sentry:** errors and traces for route handlers and the client. Release tags. `beforeSend` scrubbing.
- **Dashboards (`/admin/feeds`):** feeds by status, ingestion lag (p50/p95 of `now - last_ok_at`), parse errors by source, Moodle host drift, Google sync errors, notification queue depth.
- **Alerts:** a broken-feed rate above 10% in an hour, ingestion lag above 2 h, parse-error spikes, and 5xx above 1%. Sent to email or Telegram.

### 12.9 Environment variables (`.env.example`)

```bash
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_ENV=development
# Supabase (server-only — never NEXT_PUBLIC)
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_JWT_SECRET=
# Google (Calendar integration OAuth client)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_PUSH_CHANNEL_TOKEN=
# Jobs & webhooks
CRON_SECRET=
# Email / push
RESEND_API_KEY=
EMAIL_FROM="Cheesefork++ <hello@example.com>"
NEXT_PUBLIC_VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
# Rate limiting (optional)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
# Observability
SENTRY_DSN=
POSTHOG_KEY=
# Dev only
ALLOW_DEV_LOGIN=0
```

### 12.10 Developer documentation

- `docs/ARCHITECTURE.md`: the diagram from §10.1, layer rules and the request lifecycle.
- `docs/API.md`: generated from `shared/contracts`, with request and response examples.
- `docs/ingestion.md`: how to add a new feed source (parser + fixtures + allow-list + tests).
- `docs/adr/*`: one ADR per significant decision.
- A **"first PR" guide** that gets a new contributor from clone to a running app with fake feeds in **≤ 15 minutes**.

---

## 13. Non-functional requirements

| Area | Requirement |
|---|---|
| **Performance (client)** | Shell paint < 1.0 s and LCP < 2.0 s on mid-range Android over 4G for `/app`. Interaction (drag, status change) feedback < 100 ms. Sidebar render < 200 ms for 100 cards. 60 fps drag. Initial JS for `/app` ≤ 250 KB gzipped (FullCalendar and Tiptap lazy-loaded). |
| **Performance (API)** | p95 < 300 ms for `GET /assignments` and `GET /calendar` (week). p95 < 200 ms for mutations. Cold-start budget < 800 ms. |
| **Freshness** | New Moodle or GR++ items visible within 60 min (p95), and within 15 min for courses with a deadline in the next 72 h. Google write-back < 60 s (p95). |
| **Availability** | 99.5% monthly for the app and API. Ingestion is idempotent and can resume. A Google or Moodle outage never blocks the core app. |
| **Scale (year 1)** | 5,000 users, 20,000 feeds, 3,000 courses per year, 50,000 assignments, 2 M state rows. Ingestion keeps ≤ 1 request per course per poll window to each Technion host. |
| **Politeness to Technion systems** | Course-level dedup, conditional requests, jitter, a descriptive `User-Agent` with a contact URL, global concurrency ≤ 4 per host, and an immediate kill switch (`app_config.ingest_paused`). |
| **Security** | §10.6. OWASP ASVS L2 as the target. A third-party penetration test or peer security review before public launch. |
| **Privacy** | Data minimization. EU hosting. A privacy policy aligned with the Israeli Privacy Protection Law (including Amendment 13) and GDPR principles. Data export ≤ 60 s. Deletion completed ≤ 30 days. |
| **Accessibility** | WCAG 2.2 AA (§6.7). |
| **Internationalization** | Hebrew (default) and English. Full RTL/LTR. Locale-aware dates and numbers. Asia/Jerusalem times, displayed in the user's timezone if it differs (exchange students). |
| **Browser support** | The last 2 versions of Chrome, Edge, Firefox and Safari. iOS Safari 16.4+ (push needs the PWA installed). |
| **Reliability of data** | No data loss on drag or undo. Optimistic concurrency on state and notes. Daily database backups with point-in-time recovery (Supabase Pro). |
| **Maintainability** | Boundary rules enforced in CI (§12.3). ADRs for key decisions. The test gates in §12.6. |

---

## 14. Analytics and instrumentation

All events are **captured server-side** in the API layer (PostHog, US cloud), with the user ID **hashed**, no free text, and no feed URLs. Users can opt out in Privacy settings.

| Event | Properties | Purpose |
|---|---|---|
| `onboarding_step_completed` | `step`, `skipped`, `duration_s` | Funnel |
| `onboarding_completed` | `feeds_connected[]`, `google_connected` | Activation |
| `feed_connected` / `feed_disconnected` | `kind` | Coverage |
| `feed_broken` / `feed_recovered` | `kind`, `reason_class` | Reliability |
| `assignment_scheduled` | `source`, `via: drag|keyboard|button|autoplan`, `hours` | North star |
| `work_block_moved` / `work_block_deleted` | `via: app|google` | Planning behavior |
| `status_changed` | `from`, `to`, `auto` | Progress model |
| `progress_changed` | `bucket_from`, `bucket_to` | — |
| `peek_opened` / `page_opened` | `tab` | Engagement |
| `rating_submitted` | `prompted: bool` | Community coverage |
| `insight_posted` | `tag`, `anonymous`, `flagged` | Community health |
| `insight_reported` | `reason` | Integrity |
| `partner_invited` / `partner_accepted` | `scope` | Social |
| `gcal_connected` / `gcal_sync_error` | `error_class` | Integration health |
| `notification_sent` / `notification_opened` | `kind`, `channel` | Notification tuning |

---

## 15. Success metrics

| Type | Metric | Definition | Target (end of semester 1) |
|---|---|---|---|
| **North star** | Planned-assignment rate | Among weekly active users: open assignments due in the next 7 days with ≥ 1 work block ÷ all open assignments due in the next 7 days | **≥ 50%** |
| Activation | First-session activation | New users who connect ≥ 1 assignment feed **and** create ≥ 1 work block within 24 h | ≥ 60% |
| Engagement | WAU / MAU | — | ≥ 60% |
| Retention | W4 retention | Users active in week 4 after signup | ≥ 40% |
| Coverage | Auto-captured share | Assignments from feeds ÷ all assignments, including manual tasks tagged as homework | ≥ 90% |
| Community | Rated assignments | Assignments in courses with ≥ 20 users that reach k ≥ 5 ratings | ≥ 60% |
| Community | Insight helpfulness | Share of insights with net votes ≥ +3 | ≥ 30% |
| Integrity (guardrail) | Solution-hidden rate | Insights hidden for "solution" ÷ insights posted | < 1% |
| Integrity (guardrail) | Moderation time-to-action | Median time from auto-hide to a moderator decision | < 12 h |
| Reliability | Feed health | Feeds with `status = ok` and lag within the SLA | ≥ 97% |
| Outcome (self-reported) | On-time submission | Assignments Submitted before `due_at` ÷ assignments with any status | Trending up over the semester |
| Satisfaction | NPS (in-app, once per semester) | — | ≥ 40 |

---

## 16. Release plan

| Milestone | Duration (estimate) | Scope | Exit criteria |
|---|---|---|---|
| **M0: Foundation** | 2 weeks | Repo structure (§12.1); boundary lint rules; `server/http/route()` pipeline; Supabase schema v1 + RLS + pgTAP; Google sign-in via API routes; session cookies; `proxy.ts`; design tokens + fonts + dark mode; i18n with RTL; AppShell; CI (lint, types, unit, pgTAP, bundle scan); fixture feed server; ADR-0001 | Sign in with Google and see an empty calendar shell in Hebrew RTL and English LTR, light and dark. CI green. The bundle scan proves no Supabase keys reach the client. |
| **M1: MVP** | 5 weeks | Moodle + CheeseFork + generic ICS feeds; ingestion with dedup and change detection; semesters and catalog import; sidebar + Today's focus; calendar (FullCalendar spike → ADR-0002); drag-to-schedule + Schedule popover; status and progress; assignment page + peek; notes; custom tasks; settings, export, delete | **Closed beta** with 20–40 students across ≥ 5 courses for 2 weeks: zero data-loss bugs, feed health ≥ 95%, ≥ 50% of beta users plan at least one block per week. |
| **M2: Social + Google** | 5 weeks | GR++ feed + auto-Submitted; Google two-way sync + ICS out; Technion verification; ratings, insights, votes, reports, moderation queue; classmate pulse; partners + realtime SSE; admin feed dashboard | **Open beta** (≤ 100 Google test users until OAuth verification). Google OAuth verification submitted. ≥ 5 ratings on 30% of beta-course assignments. Moderation within 12 h. |
| **M3: Habit** | 4 weeks | Notifications (push, email digests, quiet hours, Shabbat mode); PWA + offline; workload heatmap; auto-plan; miluim mode; weekly review; focus timer; partner finder; LLM integrity pre-screen (flagged) | **Public launch** at the start of a semester. W4 retention ≥ 40%. Notification opt-out < 25%. |
| **M4: Extension** | 4 weeks | Companion browser extension (WebWork, rich Moodle descriptions, submission status, token repair); exam-period planner; course hubs | WebWork coverage in ≥ 80% of math service courses among extension users. |

**Launch timing:** a public launch is most effective in the **first two weeks of a semester**, when students set up their tools. M0–M2 should therefore finish before the semester break, with M3 landing at the start of the next semester.

---

## 17. Risks and mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | **Moodle host changes yearly** (`moodle26` → `moodle27`), breaking all feeds | High (annual) | High | `semesters.moodle_host`, host-drift detection, a reconnect flow with a deep link, and a migration checklist before every academic year. Dedup means a few reconnected users restore course data for everyone. |
| R2 | **Moodle export tokens revoked or reset** | Medium | Medium | Broken-feed banner + email, guided reconnect, dedup coverage meanwhile, and one-click repair in the extension (M4). |
| R3 | **The Technion objects** to automated access or to the community features | Medium | High | Read-only, polite polling with dedup (far less load than per-student extensions), no credentials, a clear "not affiliated" notice, and early outreach to the Technion's computing division (CIS) and the student union (אגודת הסטודנטים). Courses can opt out of community features. Kill switch. |
| R4 | **Solutions leak** through insights | Medium | High | Layered guardrails (§8.2), fast moderation, transparent policy, and cooperation with staff takedown requests. |
| R5 | **Google OAuth verification** is slow or rejected | Medium | Medium | Apply in M2 with a privacy policy, a demo video and minimal scopes (`calendar.app.created` + read-only). Until then, test mode for ≤ 100 users and the ICS-out fallback for everyone. |
| R6 | **Cold start:** too few users per course for k-anonymity | High early | Medium | A beta seeded with whole WhatsApp groups per course, "not enough data yet" states, a launch push focused on a few large courses (first-year service courses), and invite-a-classmate prompts. |
| R7 | **ICS lacks detail** (descriptions truncated, no submission status) | High | Low–Medium | Link out to the source, then the companion extension in M4. |
| R8 | **FullCalendar RTL or styling** limits the Cerca-style design | Medium | Medium | A 2-day spike at the start of M1 with explicit criteria, and dnd-kit as a fallback (ADR-0002). |
| R9 | **SSE on serverless** (connection limits, function duration) | Medium | Low | Streams reconnect after the function duration limit, the `changes?since` catch-up guarantees nothing is lost, and polling is the fallback. Revisit a dedicated realtime service if concurrent connections exceed about 2k. |
| R10 | **Name and brand conflict** with CheeseFork | Medium | Medium | Rebrand or get permission before the public launch (§18). |
| R11 | **Data breach** exposing feed tokens | Low | High | Vault encryption, service-only decryption, minimal logging, secret scanning, a security review before launch, and an incident playbook with a token-rotation notice to users. |
| R12 | **Scope creep toward a full Notion** | Medium | Medium | Non-goals (§1.4) and the "notes only on assignments and tasks" rule. |

---

## 18. Open questions

| # | Question | Options / notes | Needed by |
|---|---|---|---|
| Q1 | **Final product name and brand.** "CheeseFork" belongs to an existing, beloved project. | (a) Ask CheeseFork's maintainer for blessing or collaboration; (b) rebrand (e.g. a new name with our own cheese-wedge-and-pencil doodle). | Before the public launch (M3) |
| Q2 | **WebWork coverage before M4.** | (a) Manual add with crowd confirmation; (b) bring the extension forward, limited to WebWork; (c) wait. | M2 planning |
| Q3 | **Partner work blocks:** should partners see each other's blocks as free/busy? | Useful for scheduling joint sessions; privacy trade-off. Default off with opt-in? | M2 |
| Q4 | **Moderator recruitment.** | Student volunteers per faculty, the student union, or the founding team at first. | M2 |
| Q5 | **Course staff relationship.** | Offer staff a "verified clarification" role? It might invite official scrutiny. | Post-M3 |
| Q6 | **Monetization / cost coverage.** | Free; costs are low at first (Vercel + Supabase Pro). Sponsorship from the student union or a faculty? No ads. | Before scale |
| Q7 | **Grammatical gender in Hebrew UI.** | Neutral by default (§5.7) plus an optional setting. Confirm with user testing. | M1 |
| Q8 | **Data region vs. latency.** | EU (Frankfurt) for privacy-law comfort; Israel-region options can be evaluated later. | M0 |

---

## 19. Appendix

### 19.1 Glossary (English ↔ Hebrew)

| English | Hebrew | Notes |
|---|---|---|
| Assignment | מטלה | Also "תרגיל בית" (homework) in UI copy where natural |
| Homework | תרגיל בית / ש״ב | |
| Due date / deadline | מועד הגשה | "דדליין" acceptable informally |
| Work block | בלוק עבודה | |
| Plan / schedule | לתכנן / לשבץ | |
| Status | סטטוס | |
| Not started | טרם התחיל | Gender-neutral form |
| Stuck | תקוע | |
| In progress | בתהליך | |
| Final touches | ליטושים אחרונים | |
| Submitted | הוגש | |
| Progress | התקדמות | |
| Partner | שותפ/ה להגשה | |
| Classmate pulse | הדופק של הקורס | |
| Today's focus | להיום | |
| Insight | תובנה | |
| Tip / Pitfall / Resource / Clarification / Errata | טיפ / מלכודת / מקור / הבהרה / טעות בניסוח | |
| Difficulty | רמת קושי | |
| Reserve duty | מילואים | |
| Semester | סמסטר | Winter = חורף, Spring = אביב, Summer = קיץ |
| Course | קורס / מקצוע | |
| Exam periods | מועדי בחינות (מועד א׳ / ב׳) | |

### 19.2 Source field mappings

**Moodle ICS → `NormalizedItem`**
| ICS field | Target | Notes |
|---|---|---|
| `UID` (`{eventId}@{host}`) | `external_id = eventId` | Shared across students for course events |
| `SUMMARY` | `title` | Strip " is due" / " closes" suffixes for display, keep the original |
| `DESCRIPTION` | `description_html` | Unescape, then sanitize |
| `DTSTART` | `due_at` (or `opens_at` for "opens" events) | TZID-aware |
| `DTEND` | ignored for due events | |
| `CATEGORIES` | `course_number` | Regex for a 6/8-digit number |
| `URL` (if present) | `url` | Otherwise built from the event id: `https://{host}/calendar/view.php?view=day&time={epoch}` |
| `LAST-MODIFIED` | change hint | |

**GR++ ICS → `NormalizedItem`**
| ICS field | Target | Notes |
|---|---|---|
| `UID` containing `HW(\d+)` | `external_id = 'HW' + n` | |
| `UID` containing `.PHW` | submission signal | Sets the user's state to Submitted (auto) |
| `SUMMARY` / `SUMMARY;LANGUAGE=…` | `title` | Ban-list filter |
| `DTSTART` | `due_at` | Date-only → 23:59 Asia/Jerusalem |
| `icspasswordexpired` marker | `feed.status = 'expired'` | |
| Course | from the title or UID prefix | Course number pattern |

**CheeseFork ICS → `calendar_events`**
| ICS field | Target |
|---|---|
| `SUMMARY` | `title`, course number + lesson type (lecture/tutorial/lab) |
| `DTSTART`/`DTEND` + `RRULE`/`EXDATE` | expanded occurrences in the semester range |
| `LOCATION` | `location` |
| Exam events | `kind = 'exam'` |

### 19.3 Sample API payloads

`GET /api/v1/assignments?semester=202601` (excerpt):
```json
{
  "data": {
    "focus": ["a_7f3c…"],
    "groups": [
      {
        "course": { "id": "c_12…", "number": "234114", "name": "מבוא למדעי המחשב מ'", "colorIndex": 0 },
        "assignments": [
          {
            "id": "a_7f3c…",
            "title": "HW3 – Linked lists",
            "source": "moodle",
            "dueAt": "2027-01-07T21:59:00Z",
            "personalDueAt": null,
            "opensAt": "2026-12-24T08:00:00Z",
            "url": "https://moodle26.technion.ac.il/mod/assign/view.php?id=…",
            "tags": ["new"],
            "state": { "status": "in_progress", "progress": 40, "version": 7, "shared": true },
            "planning": { "plannedHours": 6, "estimateHours": 12, "estimateSource": "crowd" },
            "pulse": { "started": 34, "submitted": 12, "tips": 4, "difficulty": 3.4, "medianHours": 12 }
          }
        ]
      }
    ]
  },
  "meta": { "requestId": "req_01J…" }
}
```

`GET /api/v1/assignments/:id/community` (an anonymous insight as other students see it):
```json
{
  "data": {
    "aggregates": { "raters": 23, "difficultyMean": 3.4, "difficultyHist": [1,3,8,7,4], "hours": { "median": 12, "p25": 9, "p75": 16 } },
    "insights": [
      {
        "id": "i_91…",
        "tag": "pitfall",
        "body": "The autograder compiles with -O0, so deep recursion can time out. Plan for an iterative version of Q2.",
        "author": null,
        "anonymousHandle": { "label": "Classmate", "doodle": "owl" },
        "createdDay": "2026-12-28",
        "score": { "up": 41, "down": 1, "myVote": 0 },
        "mine": false
      }
    ]
  },
  "meta": { "requestId": "req_01J…", "nextCursor": "eyJ…" }
}
```

### 19.4 Requirements traceability

| User's original feature | Requirements | UX / UI | Milestone |
|---|---|---|---|
| 1. Main calendar + Notion for Technion students | FR-CAL, FR-SIDEBAR, FR-PAGE, FR-NOTES, FR-CUSTOM-TASK | §5.3 D, I · §6.1–6.2 | M1 |
| 2. Connect personal calendar + CheeseFork URL | FR-FEED-CF, FR-GCAL, FR-ICS-OUT | §5.3 A | M1 (CheeseFork), M2 (Google) |
| 3. Fetch Moodle, grades.cs and WebWork assignments | FR-FEED-MOODLE, FR-FEED-GRPP, FR-DEDUP, FR-CHANGE, §9.10 extension | §5.3 A, G, H | M1 / M2 / M4 |
| 4. Open assignments in the sidebar, drag to the calendar | FR-SIDEBAR, FR-DND | §5.3 B · §6.2 · §6.5 | M1 |
| 5. Assignments shared per class; difficulty, insights, advice (no answers) | FR-DEDUP, FR-COMMUNITY, FR-ADMIN, §8 | §5.3 E · §6.4.8 | M2 |
| 6. Per-student progress level and status | FR-STATUS, FR-PARTNER, FR-REALTIME | §5.3 C · §6.3 | M1 / M2 |
| Architecture: only API routes reach Supabase and backends | §10.2, §10.3, §12.1, §12.3 | — | M0 |
| Design: Cerca principles and theme | §4.1, §6.4 | — | M0 |

### 19.5 References

- CheeseFork: https://github.com/michael-maltsev/cheese-fork (`gh-pages` branch, `PRIVACY.md`, `ci/semester_update.py`)
- Technion SAP info fetcher: https://github.com/michael-maltsev/technion-sap-info-fetcher
- Technion++: https://github.com/TheBooker66/Technion-Plus-Plus (`src/js/cal_moodle.ts`, `src/js/service_worker.ts`)
- Moodle calendar export: https://docs.moodle.org/en/Calendar_export
- RFC 5545 (iCalendar): https://www.rfc-editor.org/rfc/rfc5545
- Google Calendar API (sync, push notifications, scopes): https://developers.google.com/calendar/api/guides/overview
- Supabase Vault: https://supabase.com/docs/guides/database/vault · pg_cron / pg_net: https://supabase.com/docs/guides/cron
- Next.js 16 docs bundled in the repo: `node_modules/next/dist/docs/` (in particular `app/guides/backend-for-frontend.md`, `app/guides/data-security.md`, `app/api-reference/file-conventions/proxy.md`, `app/api-reference/file-conventions/route.md`)
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- Design reference: Cerca (cercadating.com and its App Store listing). Used for inspiration only; no assets reused.

---

*End of document.*
