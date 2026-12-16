-- Cheesefork++ · runtime configuration (read by the server with the service role)

insert into public.app_config (key, value) values
  -- Feed host allow-list per kind (regular expressions, matched against the URL host).
  ('allowed_hosts', jsonb_build_object(
    'moodle',     jsonb_build_array('^moodle\d{2}\.technion\.ac\.il$'),
    'grpp',       jsonb_build_array('^grades\.cs\.technion\.ac\.il$'),
    'cheesefork', jsonb_build_array('^files\.cheesefork\.cf$'),
    'ics',        jsonb_build_array()  -- generic ICS: any public https host (private IPs are blocked)
  )),
  -- Kill switch for all outbound polling (PRD §13).
  ('ingest_paused', 'false'::jsonb),
  -- Feature flags, exposed through GET /api/v1/me.
  ('flags', jsonb_build_object(
    'community', false,
    'partners',  false,
    'google',    false
  )),
  -- Courses whose staff asked to disable community features (PRD §8.2).
  ('community_disabled_courses', '[]'::jsonb),
  -- GR++ title ban list (PRD FR-FEED-GRPP), used from M2.
  ('grpp_ban_list', jsonb_build_array('exam','moed','lecture','tutorial','late','מבחן','מועד','הרצאה','תרגול'))
on conflict (key) do nothing;
