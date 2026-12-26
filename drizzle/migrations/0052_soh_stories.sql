ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS has_story boolean NOT NULL DEFAULT false;

CREATE TABLE public.soh_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  logline text CHECK (logline IS NULL OR length(logline) <= 140),
  synopsis text,
  scripture_reference text,
  trailer_url text CHECK (trailer_url IS NULL OR trailer_url ~* '^https://'),
  poster_url text,
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  language_code text NOT NULL DEFAULT 'en',
  studio text DEFAULT 'Loveworld Animation Academy',
  content_note text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','coming_soon','published')),
  sort_order integer NOT NULL DEFAULT 0,
  play_count integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX soh_stories_song_id_idx ON public.soh_stories (song_id);
CREATE INDEX soh_stories_status_title_idx ON public.soh_stories (status, title);
GRANT SELECT ON public.soh_stories TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.soh_stories TO authenticated;
GRANT ALL ON public.soh_stories TO service_role;
ALTER TABLE public.soh_stories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Visitors read listed stories" ON public.soh_stories FOR SELECT TO anon
  USING (status IN ('published','coming_soon'));
CREATE POLICY "Listeners read listed stories, staff read all" ON public.soh_stories FOR SELECT TO authenticated
  USING (status IN ('published','coming_soon')
    OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));
CREATE POLICY "Staff add stories" ON public.soh_stories FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));
CREATE POLICY "Staff edit stories" ON public.soh_stories FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));
CREATE POLICY "Admins delete stories" ON public.soh_stories FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.soh_story_sources (
  story_id uuid PRIMARY KEY REFERENCES public.soh_stories(id) ON DELETE CASCADE,
  video_url text NOT NULL CHECK (video_url ~* '^https://'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.soh_story_sources TO authenticated;
GRANT ALL ON public.soh_story_sources TO service_role;
ALTER TABLE public.soh_story_sources ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Premium and staff read film links" ON public.soh_story_sources FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'editor'))
    OR ((SELECT public.has_active_premium((SELECT auth.uid())))
        AND story_id IN (SELECT s.id FROM public.soh_stories s WHERE s.status = 'published')));
CREATE POLICY "Staff add film links" ON public.soh_story_sources FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));
CREATE POLICY "Staff edit film links" ON public.soh_story_sources FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));
CREATE POLICY "Staff remove film links" ON public.soh_story_sources FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'editor')));

-- Publishing needs a film link; timestamps kept by the database.
CREATE FUNCTION public.soh_stories_before_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'published' AND NOT EXISTS (SELECT 1 FROM public.soh_story_sources WHERE story_id = NEW.id) THEN
    RAISE EXCEPTION 'Add the film link before publishing this story';
  END IF;
  IF NEW.status = 'published' AND NEW.published_at IS NULL THEN NEW.published_at := now(); END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
    IF NEW.play_count IS DISTINCT FROM OLD.play_count AND current_setting('lw.soh_play', true) IS DISTINCT FROM '1' THEN
      NEW.play_count := OLD.play_count;
    END IF;
    NEW.updated_at := CASE WHEN current_setting('lw.soh_play', true) = '1' THEN OLD.updated_at ELSE now() END;
  ELSE
    NEW.play_count := 0;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER soh_stories_biu BEFORE INSERT OR UPDATE ON public.soh_stories
  FOR EACH ROW EXECUTE FUNCTION public.soh_stories_before_write();

CREATE FUNCTION public.soh_story_sources_guard_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.soh_stories WHERE id = OLD.story_id AND status = 'published') THEN
    RAISE EXCEPTION 'Unpublish this story before removing its film link';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER soh_story_sources_bd BEFORE DELETE ON public.soh_story_sources
  FOR EACH ROW EXECUTE FUNCTION public.soh_story_sources_guard_delete();

-- songs.has_story is true exactly when the song has a published story.
CREATE FUNCTION public.soh_stories_sync_song_flag() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ids uuid[];
BEGIN
  v_ids := ARRAY[]::uuid[];
  IF TG_OP <> 'INSERT' THEN v_ids := v_ids || OLD.song_id; END IF;
  IF TG_OP <> 'DELETE' THEN v_ids := v_ids || NEW.song_id; END IF;
  UPDATE public.songs s
     SET has_story = EXISTS (SELECT 1 FROM public.soh_stories x WHERE x.song_id = s.id AND x.status = 'published')
   WHERE s.id = ANY (v_ids)
     AND s.has_story IS DISTINCT FROM EXISTS (SELECT 1 FROM public.soh_stories x WHERE x.song_id = s.id AND x.status = 'published');
  RETURN NULL;
END $$;
CREATE TRIGGER soh_stories_aiud AFTER INSERT OR DELETE OR UPDATE OF status, song_id ON public.soh_stories
  FOR EACH ROW EXECUTE FUNCTION public.soh_stories_sync_song_flag();

-- Private play log: one counted view per listener per story per hour.
CREATE TABLE public.soh_story_plays (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  story_id uuid NOT NULL REFERENCES public.soh_stories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX soh_story_plays_story_user_idx ON public.soh_story_plays (story_id, user_id, created_at DESC);
CREATE INDEX soh_story_plays_created_idx ON public.soh_story_plays (created_at);
GRANT SELECT ON public.soh_story_plays TO authenticated;
GRANT ALL ON public.soh_story_plays TO service_role;
ALTER TABLE public.soh_story_plays ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read story plays" ON public.soh_story_plays FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE FUNCTION public.record_soh_story_play(p_story_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.soh_stories WHERE id = p_story_id AND status = 'published') THEN RETURN false; END IF;
  IF NOT (public.has_active_premium(v_uid) OR public.has_role(v_uid, 'admin') OR public.has_role(v_uid, 'editor')) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.soh_story_plays WHERE story_id = p_story_id AND user_id = v_uid AND created_at > now() - interval '1 hour') THEN
    RETURN false;
  END IF;
  INSERT INTO public.soh_story_plays (story_id, user_id) VALUES (p_story_id, v_uid);
  PERFORM set_config('lw.soh_play', '1', true);
  UPDATE public.soh_stories SET play_count = play_count + 1 WHERE id = p_story_id;
  PERFORM set_config('lw.soh_play', '0', true);
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_soh_story_play(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_soh_story_play(uuid) TO authenticated, service_role;

-- Search by story title, song title or artist; each story once; exact > starts-with > other.
CREATE FUNCTION public.search_soh_stories(query text, page_limit integer DEFAULT 20, page_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, title text, logline text, poster_url text, trailer_url text, duration_seconds integer, status text,
              song_id uuid, song_title text, song_artist text, song_cover_url text, song_album text, tier integer)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (
    SELECT btrim(regexp_replace(public.search_norm(query), '[^a-z0-9]+', ' ', 'g')) AS n
  ), rows AS (
    SELECT st.*, so.title AS s_title, so.artist AS s_artist, so.cover_url AS s_cover, so.album AS s_album,
      btrim(regexp_replace(public.search_norm(st.title), '[^a-z0-9]+', ' ', 'g')) AS nt,
      btrim(regexp_replace(public.search_norm(so.title), '[^a-z0-9]+', ' ', 'g')) AS ns,
      btrim(regexp_replace(public.search_norm(so.artist), '[^a-z0-9]+', ' ', 'g')) AS na
    FROM public.soh_stories st JOIN public.songs so ON so.id = st.song_id
    WHERE st.status IN ('published','coming_soon')
  )
  SELECT r.id, r.title, r.logline, r.poster_url, r.trailer_url, r.duration_seconds, r.status,
         r.song_id, r.s_title, r.s_artist, r.s_cover, r.s_album,
         CASE WHEN q.n IN (r.nt, r.ns, r.na) THEN 1
              WHEN r.nt LIKE q.n || '%' OR r.ns LIKE q.n || '%' OR r.na LIKE q.n || '%' THEN 2
              ELSE 3 END AS tier
  FROM rows r, q
  WHERE q.n <> '' AND (r.nt LIKE '%' || q.n || '%' OR r.ns LIKE '%' || q.n || '%' OR r.na LIKE '%' || q.n || '%')
  ORDER BY tier, r.title, r.id
  LIMIT least(greatest(coalesce(page_limit, 20), 1), 50) OFFSET greatest(coalesce(page_offset, 0), 0);
$$;
GRANT EXECUTE ON FUNCTION public.search_soh_stories(text, integer, integer) TO anon, authenticated, service_role;

-- Comments (mirrors video comments; posting needs Premium, admin or editor).
CREATE TABLE public.soh_story_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL REFERENCES public.soh_stories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  parent_id uuid REFERENCES public.soh_story_comments(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  like_count integer NOT NULL DEFAULT 0,
  reply_count integer NOT NULL DEFAULT 0,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX soh_story_comments_story_idx ON public.soh_story_comments (story_id, created_at DESC);
CREATE INDEX soh_story_comments_parent_idx ON public.soh_story_comments (parent_id);
CREATE INDEX soh_story_comments_user_idx ON public.soh_story_comments (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.soh_story_comments TO authenticated;
GRANT ALL ON public.soh_story_comments TO service_role;
ALTER TABLE public.soh_story_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read story comments" ON public.soh_story_comments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Premium post as self" ON public.soh_story_comments FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND is_deleted = false AND like_count = 0 AND reply_count = 0
    AND ((SELECT public.has_active_premium((SELECT auth.uid())))
      OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
      OR (SELECT public.has_role((SELECT auth.uid()), 'editor'))));
CREATE POLICY "Edit own story comment" ON public.soh_story_comments FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Delete own story comment or admin" ON public.soh_story_comments FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.soh_story_comment_likes (
  user_id uuid NOT NULL,
  comment_id uuid NOT NULL REFERENCES public.soh_story_comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, comment_id)
);
CREATE INDEX soh_story_comment_likes_comment_idx ON public.soh_story_comment_likes (comment_id);
GRANT SELECT, INSERT, DELETE ON public.soh_story_comment_likes TO authenticated;
GRANT ALL ON public.soh_story_comment_likes TO service_role;
ALTER TABLE public.soh_story_comment_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own story likes" ON public.soh_story_comment_likes FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Like story comment as self" ON public.soh_story_comment_likes FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Unlike story comment as self" ON public.soh_story_comment_likes FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.soh_story_comments_before_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p record;
BEGIN
  IF auth.uid() IS NOT NULL AND (SELECT count(*) FROM soh_story_comments WHERE user_id = NEW.user_id AND created_at > now() - interval '1 minute') >= 5 THEN
    RAISE EXCEPTION 'You are commenting too fast. Please wait a minute.';
  END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT parent_id, story_id INTO p FROM soh_story_comments WHERE id = NEW.parent_id;
    IF p.parent_id IS NOT NULL THEN RAISE EXCEPTION 'Replies can only be one level deep'; END IF;
    NEW.story_id := p.story_id;
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.soh_story_comments_guard_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND current_setting('lw.counter', true) IS DISTINCT FROM '1' THEN
    NEW.like_count := OLD.like_count; NEW.reply_count := OLD.reply_count;
    NEW.user_id := OLD.user_id; NEW.story_id := OLD.story_id; NEW.parent_id := OLD.parent_id;
    NEW.created_at := OLD.created_at;
    IF OLD.user_id <> auth.uid() THEN NEW.body := OLD.body; END IF;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.soh_story_comments_reply_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('lw.counter','1',true);
  IF TG_OP = 'INSERT' AND NEW.parent_id IS NOT NULL THEN
    UPDATE soh_story_comments SET reply_count = reply_count + 1 WHERE id = NEW.parent_id;
  ELSIF TG_OP = 'DELETE' AND OLD.parent_id IS NOT NULL THEN
    UPDATE soh_story_comments SET reply_count = greatest(reply_count - 1, 0) WHERE id = OLD.parent_id;
  END IF;
  PERFORM set_config('lw.counter','0',true);
  RETURN NULL;
END $$;
CREATE FUNCTION public.soh_story_comment_likes_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('lw.counter','1',true);
  IF TG_OP = 'INSERT' THEN UPDATE soh_story_comments SET like_count = like_count + 1 WHERE id = NEW.comment_id;
  ELSE UPDATE soh_story_comments SET like_count = greatest(like_count - 1, 0) WHERE id = OLD.comment_id; END IF;
  PERFORM set_config('lw.counter','0',true);
  RETURN NULL;
END $$;
CREATE TRIGGER soh_story_comments_bi BEFORE INSERT ON public.soh_story_comments FOR EACH ROW EXECUTE FUNCTION public.soh_story_comments_before_insert();
CREATE TRIGGER soh_story_comments_bu BEFORE UPDATE ON public.soh_story_comments FOR EACH ROW EXECUTE FUNCTION public.soh_story_comments_guard_update();
CREATE TRIGGER soh_story_comments_ai AFTER INSERT OR DELETE ON public.soh_story_comments FOR EACH ROW EXECUTE FUNCTION public.soh_story_comments_reply_count();
CREATE TRIGGER soh_story_comment_likes_ai AFTER INSERT OR DELETE ON public.soh_story_comment_likes FOR EACH ROW EXECUTE FUNCTION public.soh_story_comment_likes_count();

CREATE FUNCTION public.delete_soh_story_comment(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.soh_story_comments; v_replies int;
BEGIN
  SELECT * INTO c FROM public.soh_story_comments WHERE id = p_id;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF auth.uid() IS NULL OR (c.user_id <> auth.uid() AND NOT public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  SELECT count(*) INTO v_replies FROM public.soh_story_comments WHERE parent_id = p_id;
  IF v_replies > 0 THEN
    PERFORM set_config('lw.counter', '1', true);
    UPDATE public.soh_story_comments SET body = 'Comment deleted', is_deleted = true, updated_at = now() WHERE id = p_id;
    RETURN 'soft';
  END IF;
  DELETE FROM public.soh_story_comments WHERE id = p_id;
  RETURN 'hard';
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_soh_story_comment(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_soh_story_comment(uuid) TO authenticated, service_role;

CREATE FUNCTION public.get_soh_story_comment_count(p_story_id uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM soh_story_comments WHERE story_id = p_story_id AND is_deleted = false;
$$;
GRANT EXECUTE ON FUNCTION public.get_soh_story_comment_count(uuid) TO anon, authenticated, service_role;

-- Admin-only summary for Analytics.
CREATE FUNCTION public.admin_soh_story_stats(p_days integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_since timestamptz := CASE WHEN p_days IS NULL THEN '-infinity'::timestamptz ELSE now() - make_interval(days => p_days) END;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN jsonb_build_object(
    'total_plays', (SELECT count(*) FROM soh_story_plays WHERE created_at >= v_since),
    'viewers', (SELECT count(DISTINCT user_id) FROM soh_story_plays WHERE created_at >= v_since),
    'stories', (SELECT count(*) FROM soh_stories WHERE status = 'published'),
    'coming_soon', (SELECT count(*) FROM soh_stories WHERE status = 'coming_soon'),
    'locked_taps', (SELECT count(*) FROM analytics_events WHERE event_type = 'soh_story_locked_tap' AND created_at >= v_since),
    'trailer_plays', (SELECT count(*) FROM analytics_events WHERE event_type = 'soh_story_trailer_play' AND created_at >= v_since),
    'top', coalesce((SELECT jsonb_agg(t) FROM (
        SELECT s.id, s.title, so.title AS song_title, count(p.id) AS plays
        FROM soh_stories s JOIN songs so ON so.id = s.song_id
        LEFT JOIN soh_story_plays p ON p.story_id = s.id AND p.created_at >= v_since
        GROUP BY s.id, s.title, so.title HAVING count(p.id) > 0
        ORDER BY count(p.id) DESC, s.title LIMIT 5) t), '[]'::jsonb)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_soh_story_stats(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_soh_story_stats(integer) TO authenticated, service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE public.soh_story_comments;