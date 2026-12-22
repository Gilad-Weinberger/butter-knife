-- Gradescope, read by the companion extension (docs/adr/0004, docs/ingestion.md "Gradescope").
-- Alone in its migration: a new enum value can't be used in the transaction that adds it.
alter type public.feed_kind add value if not exists 'gradescope';
alter type public.assignment_source add value if not exists 'gradescope';
