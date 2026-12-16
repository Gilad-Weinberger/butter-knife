-- Who teaches each lesson of a course, from the SAP catalog ("מרצה/מתרגל").
-- Keyed by the label CheeseFork puts before the course name in a lesson title,
-- "<סוג> <מס.>", e.g. {"הרצאה 10": "פרופ' ...", "תרגול 12": "מר ..."}.
-- Public catalog data: readable like the rest of public.courses.
alter table public.courses
  add column staff jsonb not null default '{}'::jsonb
  check (jsonb_typeof(staff) = 'object');
