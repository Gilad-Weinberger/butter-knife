-- A sixth assignment status: ignored. The student marks an item that isn't theirs (a form,
-- another track's homework). Its own migration: a new enum value can't be used in the
-- transaction that adds it.
alter type public.assignment_status add value if not exists 'ignored';
