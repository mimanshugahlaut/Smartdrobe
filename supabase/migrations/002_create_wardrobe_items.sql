-- Migration 002: Wardrobe Items
-- Core table for storing clothing items with AI-generated tags

CREATE TABLE IF NOT EXISTS public.wardrobe_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Images
  image_url       TEXT NOT NULL,           -- Original photo URL (Supabase Storage)
  clean_image_url TEXT,                    -- Background-removed PNG URL

  -- AI-generated garment classification
  category        TEXT,                    -- e.g. "jacket", "dress", "jeans"
  subcategory     TEXT,                    -- e.g. "blazer", "midi dress"

  -- Color data: [{hex, name, rgb}]
  colors          JSONB DEFAULT '[]'::jsonb,

  -- Attribute classification
  pattern         TEXT DEFAULT 'plain',    -- plain/striped/checked/floral/graphic/animal_print/abstract
  material        TEXT DEFAULT 'unknown',  -- denim/cotton/wool/leather/synthetic/silk
  formality       SMALLINT DEFAULT 3       -- 1=gym/lounge, 2=casual, 3=smart-casual, 4=business, 5=formal
                  CHECK (formality BETWEEN 1 AND 5),
  season          TEXT DEFAULT 'all_season', -- summer/winter/spring_autumn/all_season

  -- AI confidence
  ai_confidence   FLOAT DEFAULT 0.0,

  -- User metadata
  brand           TEXT,
  purchase_price  DECIMAL(10, 2),
  purchase_date   DATE,
  notes           TEXT,

  -- Wear tracking
  times_worn      INTEGER DEFAULT 0,
  last_worn_at    TIMESTAMPTZ,
  is_favorite     BOOLEAN DEFAULT FALSE,

  -- Soft delete
  is_archived     BOOLEAN DEFAULT FALSE,

  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for common query patterns
CREATE INDEX idx_wardrobe_items_user_id    ON public.wardrobe_items(user_id);
CREATE INDEX idx_wardrobe_items_category   ON public.wardrobe_items(user_id, category);
CREATE INDEX idx_wardrobe_items_season     ON public.wardrobe_items(user_id, season);
CREATE INDEX idx_wardrobe_items_formality  ON public.wardrobe_items(user_id, formality);
CREATE INDEX idx_wardrobe_items_favorite   ON public.wardrobe_items(user_id, is_favorite);

-- RLS
ALTER TABLE public.wardrobe_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own wardrobe"
  ON public.wardrobe_items FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert to own wardrobe"
  ON public.wardrobe_items FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own wardrobe"
  ON public.wardrobe_items FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own wardrobe"
  ON public.wardrobe_items FOR DELETE
  USING (auth.uid() = user_id);

-- Auto-update updated_at
CREATE TRIGGER wardrobe_items_updated_at
  BEFORE UPDATE ON public.wardrobe_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
