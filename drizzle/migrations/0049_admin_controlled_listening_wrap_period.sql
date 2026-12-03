CREATE OR REPLACE FUNCTION public.get_my_listening_recap()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_joined timestamptz;
  v_enabled boolean;
  v_start_text text;
  v_end_text text;
  v_start_date date;
  v_end_date date;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Sign in to view your recap' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE((SELECT value <> 'false'::jsonb FROM public.app_settings WHERE key = 'my_wrap_enabled'), true)
  INTO v_enabled;
  IF NOT v_enabled THEN
    RAISE EXCEPTION 'My 2026 Wrap is currently unavailable';
  END IF;

  SELECT NULLIF(value #>> '{}', '') INTO v_start_text FROM public.app_settings WHERE key = 'my_wrap_start_date';
  SELECT NULLIF(value #>> '{}', '') INTO v_end_text FROM public.app_settings WHERE key = 'my_wrap_end_date';

  IF v_start_text IS NULL AND v_end_text IS NULL THEN
    v_start_date := date_trunc('year', now() AT TIME ZONE 'UTC')::date;
    v_end_date := (date_trunc('year', now() AT TIME ZONE 'UTC') + interval '1 year - 1 day')::date;
  ELSE
    v_start_date := v_start_text::date;
    v_end_date := v_end_text::date;
  END IF;

  IF v_start_date IS NOT NULL AND v_end_date IS NOT NULL AND v_start_date > v_end_date THEN
    RAISE EXCEPTION 'Wrap start date must be on or before its end date';
  END IF;

  v_start := COALESCE(v_start_date::timestamp AT TIME ZONE 'UTC', '-infinity'::timestamptz);
  v_end := COALESCE((v_end_date + 1)::timestamp AT TIME ZONE 'UTC', 'infinity'::timestamptz);

  SELECT created_at INTO v_joined FROM public.profiles WHERE user_id = v_user;

  RETURN (
    WITH mine AS MATERIALIZED (
      SELECT song_id, mode, seconds_played, created_at
      FROM public.play_events
      WHERE user_id = v_user
        AND created_at >= GREATEST(COALESCE(v_joined, '-infinity'::timestamptz), v_start)
        AND created_at < v_end
    ), ranked AS (
      SELECT p.mode, s.id, s.title, s.artist, COALESCE(s.cover_url, a.cover_url) cover_url,
        count(*) plays, COALESCE(sum(p.seconds_played), 0) seconds,
        row_number() OVER (PARTITION BY p.mode ORDER BY count(*) DESC, s.title, s.id) position
      FROM mine p
      JOIN public.songs s ON s.id = p.song_id
      LEFT JOIN public.albums a ON a.id = s.album_id
      GROUP BY p.mode, s.id, s.title, s.artist, s.cover_url, a.cover_url
    ), cats AS (
      SELECT c.id, c.name, c.image_url cover_url, count(*) plays
      FROM mine p
      JOIN public.songs s ON s.id = p.song_id
      JOIN public.categories c ON c.id = s.category_id
      WHERE p.mode = 'song'
      GROUP BY c.id, c.name, c.image_url
      ORDER BY count(*) DESC, c.name, c.id
      LIMIT 5
    ), games AS (
      SELECT game_mode mode, count(*) plays, max(score) best_score, max(best_streak) best_streak
      FROM public.game_sessions
      WHERE user_id = v_user
        AND created_at >= GREATEST(COALESCE(v_joined, '-infinity'::timestamptz), v_start)
        AND created_at < v_end
      GROUP BY game_mode
      ORDER BY count(*) DESC, game_mode
    )
    SELECT jsonb_build_object(
      'joined_at', v_joined,
      'generated_at', now(),
      'tracked_since', (SELECT min(created_at) FROM mine),
      'period_start', v_start_date,
      'period_end', v_end_date,
      'total_plays', (SELECT count(*) FROM mine),
      'listening_seconds', (SELECT COALESCE(sum(seconds_played), 0) FROM mine),
      'song_plays', (SELECT count(*) FROM mine WHERE mode = 'song'),
      'karaoke_plays', (SELECT count(*) FROM mine WHERE mode = 'karaoke'),
      'video_plays', (SELECT count(*) FROM mine WHERE mode = 'video'),
      'game_plays', (SELECT COALESCE(sum(plays), 0) FROM games),
      'top_songs', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode = 'song' AND position <= 5), '[]'::jsonb),
      'top_karaoke', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode = 'karaoke' AND position <= 5), '[]'::jsonb),
      'top_videos', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode = 'video' AND position <= 5), '[]'::jsonb),
      'top_categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY plays DESC, name, id) FROM cats c), '[]'::jsonb),
      'top_games', COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY plays DESC, mode) FROM games g), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_listening_recap() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_listening_recap() TO authenticated;