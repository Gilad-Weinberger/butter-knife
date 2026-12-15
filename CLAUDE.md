# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Status

Freshly scaffolded with `create-next-app`; only the template home page exists (`app/page.tsx`, `app/layout.tsx`). There is no test framework configured yet.

## Commands

- `npm run dev`: dev server on http://localhost:3000 (Turbopack)
- `npm run build`: production build, which also type-checks
- `npm run start`: serve the production build
- `npm run lint`: ESLint (flat config in `eslint.config.mjs`, `eslint-config-next` core-web-vitals + typescript)
- `npx tsc --noEmit`: type-check only

## Stack and configuration

- **Next.js 16.5 (App Router) with React 19.3.** The installed version is newer than most training data. Before using any Next.js API, read the matching guide in `node_modules/next/dist/docs/` (`app/`, `architecture/`, `index.md`, `llms.txt`), as AGENTS.md requires.
- `next.config.ts` turns on options that change how code must be written:
  - `cacheComponents: true`: Cache Components mode. Data fetching, caching (`"use cache"`) and dynamic rendering follow the newer model, so check the docs before you add data fetching or route segment config.
  - `reactCompiler: true` (via `babel-plugin-react-compiler`): components are memoized automatically, so manual `useMemo`/`useCallback`/`memo` is usually unnecessary.
  - `partialPrefetching: true`
  - `experimental.agentFeedback: true`: `next dev` rewrites the feedback block in AGENTS.md. Commit AGENTS.md as it is rather than reverting it.
- **Tailwind CSS v4** is wired through the `@tailwindcss/turbopack` loader in `next.config.ts` (`turbopack.rules`), not PostCSS. Theme tokens are declared with `@theme inline` in `app/globals.css`. There is no `tailwind.config.js`.
- Typed route props: layouts and pages use the global `LayoutProps<"/route">` / `PageProps<"/route">` helpers that Next generates (see `app/layout.tsx`).
- Path alias `@/*` maps to the repo root.
- Fonts: Geist and Geist Mono are loaded with `next/font/google` and exposed as the CSS variables `--font-geist-sans` and `--font-geist-mono`.
