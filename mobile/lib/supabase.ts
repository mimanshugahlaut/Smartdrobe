import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '⚠️  Supabase URL or anon key missing. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// ─── Auth Helpers ─────────────────────────────────────────────────────────────

export async function signUp(email: string, password: string, displayName: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
    },
  });
  return { data, error };
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return { data, error };
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  return { error };
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  return { session: data.session, error };
}

// ─── Storage Helpers ──────────────────────────────────────────────────────────

const BUCKET = 'wardrobe-images';

/**
 * Upload an image to Supabase Storage.
 * @param userId  - The authenticated user's ID
 * @param uri     - Local file URI (from ImagePicker)
 * @param fileName - Unique file name for storage
 * @returns Public URL of the uploaded image
 */
export async function uploadWardrobeImage(
  userId: string,
  uri: string,
  fileName: string
): Promise<string> {
  const path = `${userId}/${fileName}`;

  const response = await fetch(uri);
  const blob = await response.blob();
  const arrayBuffer = await new Response(blob).arrayBuffer();

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (error) throw new Error(`Upload failed: ${error.message}`);

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// ─── Wardrobe DB Helpers ──────────────────────────────────────────────────────

export async function getWardrobeItems(userId: string) {
  const { data, error } = await supabase
    .from('wardrobe_items')
    .select('*')
    .eq('user_id', userId)
    .eq('is_archived', false)
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function getWardrobeItem(itemId: string) {
  const { data, error } = await supabase
    .from('wardrobe_items')
    .select('*')
    .eq('id', itemId)
    .single();
  return { data, error };
}

export async function createWardrobeItem(item: {
  user_id: string;
  image_url: string;
  clean_image_url?: string;
  category?: string;
  subcategory?: string;
  colors?: Array<{ hex: string; name: string; rgb: number[] }>;
  pattern?: string;
  material?: string;
  formality?: number;
  season?: string;
  ai_confidence?: number;
}) {
  const { data, error } = await supabase
    .from('wardrobe_items')
    .insert(item)
    .select()
    .single();
  return { data, error };
}

export async function updateWardrobeItem(itemId: string, updates: Record<string, unknown>) {
  const { data, error } = await supabase
    .from('wardrobe_items')
    .update(updates)
    .eq('id', itemId)
    .select()
    .single();
  return { data, error };
}

export async function deleteWardrobeItem(itemId: string) {
  const { error } = await supabase
    .from('wardrobe_items')
    .update({ is_archived: true })
    .eq('id', itemId);
  return { error };
}

export async function incrementWearCount(itemId: string) {
  const { data, error } = await supabase.rpc('increment_wear_count', { item_id: itemId });
  return { data, error };
}

// ─── Outfits DB Helpers ───────────────────────────────────────────────────────

export async function getOutfits(userId: string) {
  const { data, error } = await supabase
    .from('outfits')
    .select(`
      *,
      outfit_items (
        *,
        wardrobe_items (*)
      )
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function createOutfit(outfit: {
  user_id: string;
  name?: string;
  occasion?: string;
  season?: string;
  compatibility_score?: number;
  weather_suitability?: number;
  overall_score?: number;
}) {
  const { data, error } = await supabase
    .from('outfits')
    .insert(outfit)
    .select()
    .single();
  return { data, error };
}

export async function addOutfitItems(
  outfitId: string,
  items: { item_id: string; position: string }[]
) {
  const rows = items.map((item) => ({ outfit_id: outfitId, ...item }));
  const { data, error } = await supabase.from('outfit_items').insert(rows).select();
  return { data, error };
}

/**
 * Full save: creates the outfit row then inserts all junction items.
 * Returns the created outfit with items attached.
 */
export async function saveOutfitWithItems(
  outfit: {
    user_id: string;
    name?: string;
    occasion?: string;
    season?: string;
    compatibility_score?: number;
    weather_suitability?: number;
    overall_score?: number;
  },
  items: { item_id: string; position: string }[]
) {
  const { data: outfitData, error: outfitError } = await createOutfit(outfit);
  if (outfitError || !outfitData) return { data: null, error: outfitError };

  const { error: itemsError } = await addOutfitItems(outfitData.id, items);
  if (itemsError) {
    // Clean up orphaned outfit row
    await supabase.from('outfits').delete().eq('id', outfitData.id);
    return { data: null, error: itemsError };
  }

  return { data: outfitData, error: null };
}

export async function deleteOutfit(outfitId: string) {
  // outfit_items will cascade-delete via FK
  const { error } = await supabase.from('outfits').delete().eq('id', outfitId);
  return { error };
}

export async function toggleOutfitFavorite(outfitId: string, isFavorite: boolean) {
  const { data, error } = await supabase
    .from('outfits')
    .update({ is_favorite: isFavorite, updated_at: new Date().toISOString() })
    .eq('id', outfitId)
    .select()
    .single();
  return { data, error };
}

export async function incrementOutfitWear(
  outfitId: string,
  itemIds: string[]
) {
  // Increment outfit wear count
  const { error: outfitError } = await supabase.rpc('increment_outfit_wear', {
    outfit_id: outfitId,
  });

  // Increment each wardrobe item's wear count
  for (const id of itemIds) {
    await supabase.rpc('increment_wear_count', { item_id: id });
  }

  return { error: outfitError };
}

// ─── Profile Helpers ──────────────────────────────────────────────────────────

export async function getProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  return { data, error };
}

export async function updateProfile(userId: string, updates: Record<string, unknown>) {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select()
    .single();
  return { data, error };
}

// ─── User Preferences Helpers ─────────────────────────────────────────────────

export async function getUserPreferences(userId: string) {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return { data, error };
}

export async function upsertUserPreferences(
  userId: string,
  prefs: {
    preferred_styles?: string[];
    avoided_styles?: string[];
    preferred_colors?: string[];
    avoided_colors?: string[];
    body_type?: string;
    preferred_fit?: string;
    daily_outfit_reminder?: boolean;
    reminder_time?: string;
  }
) {
  const { data, error } = await supabase
    .from('user_preferences')
    .upsert({ user_id: userId, ...prefs }, { onConflict: 'user_id' })
    .select()
    .single();
  return { data, error };
}

// ─── Outfit Wear History Helpers ──────────────────────────────────────────────

export async function logOutfitWear(
  userId: string,
  outfitId: string | null,
  wornDate: string,  // ISO date string: 'YYYY-MM-DD'
  occasion?: string,
  notes?: string
) {
  const { data, error } = await supabase
    .from('outfit_wears')
    .insert({ user_id: userId, outfit_id: outfitId, worn_date: wornDate, occasion, notes })
    .select()
    .single();
  return { data, error };
}

export async function getWearHistory(
  userId: string,
  startDate: string,
  endDate: string
) {
  const { data, error } = await supabase
    .from('outfit_wears')
    .select(`
      *,
      outfits (
        id,
        name,
        occasion,
        compatibility_score,
        overall_score,
        outfit_items (
          position,
          wardrobe_items (id, image_url, clean_image_url, category)
        )
      )
    `)
    .eq('user_id', userId)
    .gte('worn_date', startDate)
    .lte('worn_date', endDate)
    .order('worn_date', { ascending: false });
  return { data, error };
}

export async function getWornDatesForMonth(
  userId: string,
  year: number,
  month: number  // 1-indexed
) {
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, '0')}-${lastDay}`;

  const { data, error } = await supabase
    .from('outfit_wears')
    .select('worn_date')
    .eq('user_id', userId)
    .gte('worn_date', startDate)
    .lte('worn_date', endDate);

  return { data: data?.map((r) => r.worn_date) ?? [], error };
}
