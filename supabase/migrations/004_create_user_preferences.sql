-- Migration 004: User Preferences + Wardrobe Stats View

-- User style preferences for personalized suggestions
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Style preferences
  preferred_styles     JSONB DEFAULT '["casual"]'::jsonb,  -- ["casual","formal","streetwear","minimalist"]
  avoided_styles       JSONB DEFAULT '[]'::jsonb,

  -- Color preferences
  preferred_colors     JSONB DEFAULT '[]'::jsonb,   -- list of color names
  avoided_colors       JSONB DEFAULT '[]'::jsonb,

  -- Body / fit
  body_type            TEXT,                         -- "athletic", "slim", "plus", etc.
  preferred_fit        TEXT DEFAULT 'regular',       -- "slim", "regular", "oversized"

  -- Notification preferences
  daily_outfit_reminder BOOLEAN DEFAULT TRUE,
  reminder_time        TIME DEFAULT '08:00:00',

  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own preferences"
  ON public.user_preferences FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can upsert own preferences"
  ON public.user_preferences FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own preferences"
  ON public.user_preferences FOR UPDATE USING (auth.uid() = user_id);

CREATE TRIGGER user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ─── Helpful View: Wardrobe Statistics per User ───────────────────────────────
CREATE OR REPLACE VIEW public.wardrobe_stats AS
SELECT
  user_id,
  COUNT(*)                                         AS total_items,
  COUNT(*) FILTER (WHERE is_favorite)              AS favorite_count,
  COUNT(*) FILTER (WHERE is_archived)              AS archived_count,
  COUNT(DISTINCT category)                         AS unique_categories,
  AVG(formality)                                   AS avg_formality,
  SUM(times_worn)                                  AS total_wears,
  ROUND(
    SUM(purchase_price) / NULLIF(SUM(times_worn), 0), 2
  )                                                AS avg_cost_per_wear,
  MAX(last_worn_at)                                AS last_activity
FROM public.wardrobe_items
WHERE NOT is_archived
GROUP BY user_id;

-- RLS on the view (via underlying table policies)
