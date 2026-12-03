CREATE TABLE public.daily_premium_play_counts (
  user_id uuid NOT NULL,
  play_date date NOT NULL,
  song_count integer NOT NULL DEFAULT 0 CHECK (song_count >= 0 AND song_count <= 3),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, play_date)
);

GRANT SELECT ON public.daily_premium_play_counts TO authenticated;
GRANT ALL ON public.daily_premium_play_counts TO service_role;
ALTER TABLE public.daily_premium_play_counts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own daily premium play count"
ON public.daily_premium_play_counts FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.daily_premium_limit_enforced(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL
    AND COALESCE((SELECT value #>> '{}' FROM public.app_settings WHERE key = 'free_track_end_behavior'), 'daily_limit') = 'daily_limit'
    AND NOT EXISTS (
      SELECT 1 FROM public.user_subscriptions us
      WHERE us.user_id = p_user_id
        AND us.subscription::text IN ('premium', 'trial')
        AND (us.subscription_expiry_date IS NULL OR us.subscription_expiry_date > now())
    )
    AND NOT public.has_role(p_user_id, 'admin')
    AND NOT public.has_role(p_user_id, 'editor');
$$;

REVOKE EXECUTE ON FUNCTION public.daily_premium_limit_enforced(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_premium_limit_enforced(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_daily_premium_limit_status()
RETURNS TABLE(play_count integer, daily_limit integer, limit_reached boolean, enforced boolean, resets_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_play_date date := (now() AT TIME ZONE 'UTC')::date;
  v_count integer := 0;
  v_enforced boolean;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  v_enforced := public.daily_premium_limit_enforced(v_user_id);
  SELECT d.song_count INTO v_count
  FROM public.daily_premium_play_counts d
  WHERE d.user_id = v_user_id AND d.play_date = v_play_date;
  RETURN QUERY SELECT COALESCE(v_count, 0), 3,
    v_enforced AND COALESCE(v_count, 0) >= 3,
    v_enforced,
    ((v_play_date + 1)::timestamp AT TIME ZONE 'UTC');
END;
$$;

CREATE OR REPLACE FUNCTION public.record_completed_premium_song(p_song_id uuid)
RETURNS TABLE(play_count integer, daily_limit integer, limit_reached boolean, enforced boolean, resets_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_play_date date := (now() AT TIME ZONE 'UTC')::date;
  v_is_free boolean;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT public.daily_premium_limit_enforced(v_user_id) THEN
    RETURN QUERY SELECT * FROM public.get_daily_premium_limit_status();
    RETURN;
  END IF;

  SELECT s.is_free_download INTO v_is_free FROM public.songs s WHERE s.id = p_song_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Song not found'; END IF;
  IF COALESCE(v_is_free, false) THEN
    RETURN QUERY SELECT * FROM public.get_daily_premium_limit_status();
    RETURN;
  END IF;

  INSERT INTO public.daily_premium_play_counts (user_id, play_date, song_count, updated_at)
  VALUES (v_user_id, v_play_date, 1, now())
  ON CONFLICT (user_id, play_date) DO UPDATE
    SET song_count = LEAST(3, public.daily_premium_play_counts.song_count + 1),
        updated_at = now();

  RETURN QUERY SELECT * FROM public.get_daily_premium_limit_status();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_daily_premium_limit_status() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.record_completed_premium_song(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_premium_limit_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_completed_premium_song(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_premium_limit_status() TO service_role;
GRANT EXECUTE ON FUNCTION public.record_completed_premium_song(uuid) TO service_role;