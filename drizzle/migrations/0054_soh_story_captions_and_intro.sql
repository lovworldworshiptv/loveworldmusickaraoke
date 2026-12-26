ALTER TABLE public.soh_stories
  ADD COLUMN IF NOT EXISTS captions_url text,
  ADD COLUMN IF NOT EXISTS intro_end_seconds integer CHECK (intro_end_seconds IS NULL OR intro_end_seconds BETWEEN 1 AND 600);