-- Migration 005: Outfit Wear History + Outfit Wear RPC
-- Tracks which outfit was worn on which date for the wear calendar feature

CREATE TABLE IF NOT EXISTS public.outfit_wears (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  outfit_id  UUID REFERENCES public.outfits(id) ON DELETE SET NULL,

  worn_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  occasion   TEXT,
  notes      TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for calendar queries
CREATE INDEX idx_outfit_wears_user_date ON public.outfit_wears(user_id, worn_date);
CREATE INDEX idx_outfit_wears_outfit    ON public.outfit_wears(outfit_id);

-- RLS
ALTER TABLE public.outfit_wears ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own wear history"
  ON public.outfit_wears FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can log own wear history"
  ON public.outfit_wears FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own wear history"
  ON public.outfit_wears FOR DELETE USING (auth.uid() = user_id);


-- ─── RPC: increment_outfit_wear ──────────────────────────────────────────────
-- Atomically bumps times_worn and sets last_worn_at on an outfit row.

CREATE OR REPLACE FUNCTION public.increment_outfit_wear(outfit_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.outfits
  SET
    times_worn   = times_worn + 1,
    last_worn_at = NOW(),
    updated_at   = NOW()
  WHERE id = outfit_id
    AND user_id = auth.uid();
END;
$$;


-- ─── RPC: get_wear_streak ────────────────────────────────────────────────────
-- Returns the user's current consecutive-day outfit logging streak.

CREATE OR REPLACE FUNCTION public.get_wear_streak(p_user_id UUID)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  streak      INTEGER := 0;
  check_date  DATE    := CURRENT_DATE;
  has_entry   BOOLEAN;
BEGIN
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.outfit_wears
      WHERE user_id = p_user_id AND worn_date = check_date
    ) INTO has_entry;

    EXIT WHEN NOT has_entry;
    streak     := streak + 1;
    check_date := check_date - INTERVAL '1 day';
  END LOOP;
  RETURN streak;
END;
$$;
