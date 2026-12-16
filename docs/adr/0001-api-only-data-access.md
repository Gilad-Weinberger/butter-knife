# ADR-0001: The browser only talks to our API

Status: accepted (2026-12)

## Context

Supabase lets the browser query Postgres directly with the publishable key and RLS. That would spread data access across client components and make the publishable key, the project URL and the session tokens visible to page JavaScript.

## Decision

- The browser calls only same-origin `/api/v1/*` Route Handlers. No `@supabase/*` import outside `server/**` (ESLint), no `NEXT_PUBLIC_SUPABASE_*` (`scripts/check-env.ts`), no Supabase URL or key in the client bundle (`scripts/check-bundle.ts`), and `connect-src 'self'` in the CSP.
- Sessions are HttpOnly cookies set by our routes.
- Route Handlers query with a user-scoped client, so RLS still applies as a second layer.

## Consequences

- One place for validation, rate limits, CSRF and error shapes (`route()`).
- Realtime features (M2) go through our own SSE endpoints instead of Supabase Realtime in the browser.
- A little more server code per feature.
