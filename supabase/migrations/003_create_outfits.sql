-- Migration 003: Outfits
-- Stores saved outfits (collections of wardrobe items)

CREATE TABLE IF NOT EXISTS public.outfits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  name                TEXT,                    -- User-given name (e.g. "Monday Work Outfit")
  occasion            TEXT DEFAULT 'casual',   -- casual/work/date/gym/formal
  season              TEXT DEFAULT 'all_season',

  -- ML-computed scores
  compatibility_score FLOAT DEFAULT 0.0,       -- 0–1 from MobileNetV3 Siamese
  weather_suitability FLOAT DEFAULT 0.0,       -- 0–1 weather match score
  overall_score       FLOAT DEFAULT 0.0,       -- weighted combination

  -- Wear tracking
  times_worn          INTEGER DEFAULT 0,
  last_worn_at        TIMESTAMPTZ,
  is_favorite         BOOLEAN DEFAULT FALSE,

  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Junction table: which items are in each outfit
CREATE TABLE IF NOT EXISTS public.outfit_items (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outfit_id  UUID NOT NULL REFERENCES public.outfits(id) ON DELETE CASCADE,
  item_id    UUID NOT NULL REFERENCES public.wardrobe_items(id) ON DELETE CASCADE,
  position   TEXT NOT NULL DEFAULT 'top',  -- top/bottom/shoes/outerwear/accessory/full_body
  UNIQUE (outfit_id, item_id)
);

-- Indexes
CREATE INDEX idx_outfits_user_id   ON public.outfits(user_id);
CREATE INDEX idx_outfit_items_outfit ON public.outfit_items(outfit_id);
CREATE INDEX idx_outfit_items_item   ON public.outfit_items(item_id);

-- RLS on outfits
ALTER TABLE public.outfits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own outfits"
  ON public.outfits FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own outfits"
  ON public.outfits FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own outfits"
  ON public.outfits FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own outfits"
  ON public.outfits FOR DELETE USING (auth.uid() = user_id);

-- RLS on outfit_items (via outfit ownership)
ALTER TABLE public.outfit_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own outfit items"
  ON public.outfit_items FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.outfits o
    WHERE o.id = outfit_id AND o.user_id = auth.uid()
  ));
CREATE POLICY "Users can insert into own outfit items"
  ON public.outfit_items FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.outfits o
    WHERE o.id = outfit_id AND o.user_id = auth.uid()
  ));
CREATE POLICY "Users can delete own outfit items"
  ON public.outfit_items FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM public.outfits o
    WHERE o.id = outfit_id AND o.user_id = auth.uid()
  ));

-- Auto-update updated_at
CREATE TRIGGER outfits_updated_at
  BEFORE UPDATE ON public.outfits
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
