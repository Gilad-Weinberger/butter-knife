-- Midterms of each course, from the SAP catalog ("בוחן מועד א", …). CheeseFork's
-- calendar export has only the finals. A list of {label, date, start, end}; start and
-- end are "HH:mm" in Jerusalem, or null when the hours aren't published.
-- Public catalog data: readable like the rest of public.courses.
alter table public.courses
  add column midterms jsonb not null default '[]'::jsonb
  check (jsonb_typeof(midterms) = 'array');
