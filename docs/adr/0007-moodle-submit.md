# ADR-0007: Homework files and submitting to Moodle

Status: accepted (2026-12)

## Context

Students asked to see an assignment's files and submit it without leaving Cheesefork++. The Moodle key we keep for submitted tracking can do both: the Moodle phone app uses the same functions. Until now we promised only to read. The Technion hasn't approved this connection (terms, "Moodle with submissions").

A failed or wrong submission can cost a grade. So the rules below prefer sending the student to Moodle over guessing.

## Decision

- **Only when the student presses "Yes, submit"**, after a page that shows the course, the files and what they replace. There is no Claude tool for it.
- **Reading and writing are apart.** `wsCall` keeps its read-only allow-list. `server/ingest/moodle-submit.ts` is the only file that calls the two submit functions, and only `moodle-homework.service.ts` uses it. A unit test checks both.
- **Files pass through.** They are never stored, and their names are never logged. Our host takes 4.5 MB per request, so files over 4 MB are submitted in Moodle.
- **A receipt for each upload.** Saving an empty or expired upload area erases what the student submitted before. Every upload returns a signed receipt (student, assignment, area, names, sizes, 30 minutes), and submitting needs one with at least one file.
- **Nothing is sent twice.** After saving, we ask Moodle what it has. "Done" appears only if the names, sizes and status match. If not, or if no answer came, the student is told to check in Moodle.
- **Unsupported cases open Moodle**: typed text, unknown file groups, a statement Moodle doesn't send, closed or locked assignments.
- **`shared/moodle-submit-switch.ts` turns submitting off** without touching the rest.

### An assignment's files

Moodle rarely says which file holds the questions. In a check of 16 real assignments, one had a file attached. So `shared/domain/moodle-files.ts` compares the names, homework numbers, sections and places of the files on the course page, and shows a likely match with the label "Found in the course page". When it can't tell, it shows nothing. The student can pick another file, and we keep Moodle's item number.

- **The list is saved with every Moodle sync** (`assignment_files`, one row per student and assignment), and all lists load with the page, so the popup shows them at once. It belongs to the Moodle connection and is deleted with it. Only the server writes it, because the server fetches the addresses in it; each address must be on the student's own Moodle. Missing lists are looked up when the page opens. A popup asks Moodle only if it is opened before that.

- The browser never sees a file's Moodle address or the key. It gets a signed name for the file, bound to the student.
- Only a file that starts with `%PDF-` is shown by the browser. Everything else is downloaded, so a course file can't run as a page of ours.

## Consequences

- The privacy policy, the terms and the extension's store texts say the key is also used to submit.
- If the Technion changes or blocks these functions, submitting stops and the button leads to Moodle. Submitted tracking has its own checks and keeps working.
- Never test against the real Moodle. The fixture server plays every case: `dev/fixture-server/moodle-homework.ts`.
