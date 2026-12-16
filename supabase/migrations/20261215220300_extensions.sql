-- S1: trigram search for course names (courses_name_*_trgm_idx).
-- pg_net, pg_cron (S13) and pgtap (S11) are enabled later, each with its own approval.
create extension if not exists pg_trgm with schema extensions;
