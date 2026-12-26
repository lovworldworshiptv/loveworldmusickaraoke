DROP POLICY IF EXISTS "Read story comments" ON public.soh_story_comments;

CREATE POLICY "Read comments on visible stories"
  ON public.soh_story_comments
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR story_id IN (SELECT s.id FROM public.soh_stories s)
  );