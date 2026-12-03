CREATE OR REPLACE FUNCTION public.get_my_listening_recap()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_user uuid := auth.uid(); v_joined timestamptz;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to view your recap' USING ERRCODE = '42501'; END IF;
  SELECT created_at INTO v_joined FROM public.profiles WHERE user_id = v_user;
  RETURN (
    WITH mine AS MATERIALIZED (
      SELECT song_id, mode, seconds_played, created_at FROM public.play_events
      WHERE user_id = v_user AND created_at >= coalesce(v_joined, '-infinity'::timestamptz)
    ), ranked AS (
      SELECT p.mode, s.id, s.title, s.artist, coalesce(s.cover_url,a.cover_url) cover_url,
        count(*) plays, coalesce(sum(p.seconds_played),0) seconds,
        row_number() OVER (PARTITION BY p.mode ORDER BY count(*) DESC, s.title, s.id) position
      FROM mine p JOIN public.songs s ON s.id = p.song_id LEFT JOIN public.albums a ON a.id = s.album_id
      GROUP BY p.mode,s.id,s.title,s.artist,s.cover_url,a.cover_url
    ), cats AS (
      SELECT c.id,c.name,c.image_url cover_url,count(*) plays
      FROM mine p JOIN public.songs s ON s.id=p.song_id JOIN public.categories c ON c.id=s.category_id
      WHERE p.mode='song' GROUP BY c.id,c.name,c.image_url
      ORDER BY count(*) DESC,c.name,c.id LIMIT 5
    ), games AS (
      SELECT game_mode mode,count(*) plays,max(score) best_score,max(best_streak) best_streak
      FROM public.game_sessions WHERE user_id=v_user AND created_at >= coalesce(v_joined,'-infinity'::timestamptz)
      GROUP BY game_mode ORDER BY count(*) DESC,game_mode
    )
    SELECT jsonb_build_object(
      'joined_at',v_joined,'generated_at',now(),'tracked_since',(SELECT min(created_at) FROM mine),
      'total_plays',(SELECT count(*) FROM mine),
      'listening_seconds',(SELECT coalesce(sum(seconds_played),0) FROM mine),
      'song_plays',(SELECT count(*) FROM mine WHERE mode='song'),
      'karaoke_plays',(SELECT count(*) FROM mine WHERE mode='karaoke'),
      'video_plays',(SELECT count(*) FROM mine WHERE mode='video'),
      'game_plays',(SELECT coalesce(sum(plays),0) FROM games),
      'top_songs',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode='song' AND position<=5),'[]'::jsonb),
      'top_karaoke',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode='karaoke' AND position<=5),'[]'::jsonb),
      'top_videos',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY position) FROM ranked r WHERE mode='video' AND position<=5),'[]'::jsonb),
      'top_categories',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY plays DESC,name,id) FROM cats c),'[]'::jsonb),
      'top_games',coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY plays DESC,mode) FROM games g),'[]'::jsonb)
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_listening_recap() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_listening_recap() TO authenticated;