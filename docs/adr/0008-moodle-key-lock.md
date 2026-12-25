# ADR-0008: An extra lock on students' Moodle keys

Status: accepted (2026-12)

## Context

A Moodle key acts as the student: it reads their courses and can submit homework (ADR-0007). Students can't cancel it themselves, and changing the Technion password doesn't cancel it. Keys are in Supabase Vault, which protects a stolen database copy, but whoever holds the Supabase secret key can read them all. That key is also on developers' computers.

## Decision

- **Our server locks each key before it goes to Vault**, with `MOODLE_KEY_SECRET`, which Supabase never sees (`server/ingest/key-lock.ts`, AES-256-GCM). Opening a key now takes both Supabase and our server's secret.
- **The live site and every developer's computer have different secrets.** A developer's `.env.local` can't open a real student's key. Preview uses the live secret, because it serves the same students.
- **A locked key belongs to one student.** The student's id is part of the lock, so it won't open in another row. The semester isn't, because its code can change.
- **No secret, no connecting.** Without `MOODLE_KEY_SECRET`, connecting answers `maintenance` before the student signs in. A key is never saved unlocked.
- **A key we can't open is our problem, not the student's.** All servers share one database, so a sync from a developer's computer meets keys it can't open. It skips them and leaves the connection's health alone. The live site logs `moodle_key.locked` and tries again after an hour.
- **Older keys are locked by the next sync** on the live site (`APP_ENV=production`), before Moodle is asked. Students don't reconnect.

Only Moodle keys (`moodle_ws`) are locked. Calendar links can only read a calendar, and stay as they were.

## What it doesn't protect

- Someone who controls our server, or publishes code to it: the server has to open keys to use them.
- Database backups made before a key was locked, until they expire.

## Replacing the secret

1. Set `MOODLE_KEY_SECRET_PREVIOUS` to the old secret and `MOODLE_KEY_SECRET` to a new one, and publish.
2. Each sync locks its key with the new secret. A broken connection isn't synced, so it keeps the old lock until the student reconnects.
3. The second part of a stored key (`bk1.<lock id>.…`) says which secret locked it. When no working connection has the old id, remove `MOODLE_KEY_SECRET_PREVIOUS`.

## If the secret is lost

Keep a copy in a password manager. Without it the keys can't be opened by anyone. Set a new secret, then mark the `moodle_ws` feeds `broken` (needs the owner's approval, like every data change), so students see Reconnect. Nothing else is lost.

## If something leaked

- **The Supabase secret key only:** replace it. Locked Moodle keys stay closed, but calendar links and other data were readable.
- **The lock secret only:** replace it as above. It opens nothing without the database.
- **Both, or our server:** replace both, delete the stored Moodle keys, tell the students, and ask the Technion to cancel the keys. Deleting our copy doesn't stop a stolen one.

## Consequences

- Going back to code from before this change leaves locked keys unreadable: syncs fail until the newer code is published again. Nothing is lost.
- Don't connect a real account from a local server. The live site couldn't open that key until the student reconnects there.
