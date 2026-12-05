CREATE TABLE public.wrap_generations (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
 generated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wrap_generations TO authenticated;
GRANT ALL ON public.wrap_generations TO service_role;
ALTER TABLE public.wrap_generations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read wrap generations" ON public.wrap_generations FOR SELECT TO authenticated USING ((SELECT public.has_role(auth.uid(), 'admin')));
CREATE INDEX wrap_generations_time_idx ON public.wrap_generations(generated_at DESC, id);
CREATE INDEX wrap_generations_user_idx ON public.wrap_generations(user_id, generated_at DESC);
COMMENT ON TABLE public.wrap_generations IS 'Successful Wrap card generation, once per opening. Tracking begins at release; no historical backfill.';
CREATE FUNCTION public.record_wrap_generation(p_generation_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
 IF p_generation_id IS NULL THEN RAISE EXCEPTION 'Generation ID required' USING ERRCODE = '22023'; END IF;
 IF COALESCE((SELECT value = 'false'::jsonb FROM public.app_settings WHERE key = 'my_wrap_enabled'), false) THEN
  RAISE EXCEPTION 'Wrap is currently unavailable' USING ERRCODE = '42501';
 END IF;
 INSERT INTO public.wrap_generations(id, user_id) VALUES(p_generation_id, v_user) ON CONFLICT(id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.record_wrap_generation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_wrap_generation(uuid) TO authenticated, service_role;
CREATE FUNCTION public.admin_wrap_insights(p_days integer DEFAULT 30, p_search text DEFAULT '', p_offset integer DEFAULT 0, p_limit integer DEFAULT 25) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_start timestamptz; v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
  RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
 END IF;
 v_start := CASE WHEN p_days IS NULL THEN '-infinity'::timestamptz ELSE now() - make_interval(days => greatest(1, least(p_days, 3650))) END;
 WITH scoped AS MATERIALIZED (
  SELECT * FROM public.wrap_generations WHERE generated_at >= v_start
 ), people AS MATERIALIZED (
  SELECT g.user_id, p.username, p.avatar_url, count(*) generations,
    min(g.generated_at) first_generated_at, max(g.generated_at) last_generated_at
  FROM scoped g JOIN public.profiles p ON p.user_id = g.user_id
  GROUP BY g.user_id, p.username, p.avatar_url
 ), matched AS MATERIALIZED (
  SELECT * FROM people WHERE position(lower(left(trim(coalesce(p_search, '')), 100)) in lower(coalesce(username, 'Listener'))) > 0
 ), paged AS (
  SELECT * FROM matched ORDER BY last_generated_at DESC, user_id
  OFFSET greatest(coalesce(p_offset, 0), 0) LIMIT greatest(1, least(coalesce(p_limit, 25), 100))
 ) SELECT jsonb_build_object(
  'generations', (SELECT count(*) FROM scoped),
  'users', (SELECT count(*) FROM people),
  'repeat_users', (SELECT count(*) FROM people WHERE generations > 1),
  'registered_users', (SELECT count(*) FROM public.profiles),
  'tracked_since', (SELECT min(generated_at) FROM public.wrap_generations),
  'matched_users', (SELECT count(*) FROM matched),
  'people', coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY last_generated_at DESC, user_id) FROM paged p), '[]'::jsonb)
 ) INTO v_result;
 RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_wrap_insights(integer, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_wrap_insights(integer, text, integer, integer) TO authenticated, service_role;