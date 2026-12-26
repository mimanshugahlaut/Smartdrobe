/**
 * outfitStore — Zustand store for saved outfits (Phase 3).
 *
 * Handles: fetching, saving, deleting, favoriting, and wear tracking for
 * user-saved outfits backed by Supabase.
 */
import { create } from 'zustand';
import {
  getOutfits,
  saveOutfitWithItems,
  deleteOutfit,
  toggleOutfitFavorite,
  incrementOutfitWear,
  logOutfitWear,
} from '../lib/supabase';
import type { Outfit } from '../types';

interface SaveOutfitParams {
  userId: string;
  name?: string;
  occasion?: string;
  season?: string;
  compatibilityScore?: number;
  weatherSuitability?: number;
  overallScore?: number;
  items: { item_id: string; position: string }[];
}

interface OutfitState {
  outfits: Outfit[];
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchOutfits: (userId: string) => Promise<void>;
  saveOutfit: (params: SaveOutfitParams) => Promise<{ id: string } | null>;
  wearOutfit: (outfitId: string, itemIds: string[], userId: string, occasion?: string) => Promise<void>;
  removeOutfit: (outfitId: string) => Promise<void>;
  toggleFavorite: (outfitId: string, isFavorite: boolean) => Promise<void>;
  reset: () => void;
}

export const useOutfitStore = create<OutfitState>((set, get) => ({
  outfits: [],
  isLoading: false,
  error: null,

  fetchOutfits: async (userId: string) => {
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await getOutfits(userId);
      if (error) throw new Error(error.message);
      set({ outfits: (data as Outfit[]) ?? [], isLoading: false });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to load outfits',
        isLoading: false,
      });
    }
  },

  saveOutfit: async (params: SaveOutfitParams) => {
    try {
      const { data, error } = await saveOutfitWithItems(
        {
          user_id: params.userId,
          name: params.name,
          occasion: params.occasion ?? 'casual',
          season: params.season,
          compatibility_score: params.compatibilityScore ?? 0,
          weather_suitability: params.weatherSuitability ?? 0,
          overall_score: params.overallScore ?? 0,
        },
        params.items
      );

      if (error || !data) {
        console.error('Failed to save outfit:', error);
        return null;
      }

      // Refresh outfits list to get the full outfit with joined items
      await get().fetchOutfits(params.userId);
      return { id: data.id };
    } catch (err) {
      console.error('saveOutfit error:', err);
      return null;
    }
  },

  wearOutfit: async (outfitId: string, itemIds: string[], userId: string, occasion?: string) => {
    try {
      // Optimistic update — bump times_worn in local state
      set((state) => ({
        outfits: state.outfits.map((o) =>
          o.id === outfitId
            ? { ...o, times_worn: o.times_worn + 1, last_worn_at: new Date().toISOString() }
            : o
        ),
      }));

      // Persist to DB
      await incrementOutfitWear(outfitId, itemIds);

      // Log the wear event
      const today = new Date().toISOString().split('T')[0];
      await logOutfitWear(userId, outfitId, today, occasion);
    } catch (err) {
      console.error('wearOutfit error:', err);
    }
  },

  removeOutfit: async (outfitId: string) => {
    // Optimistic remove
    set((state) => ({ outfits: state.outfits.filter((o) => o.id !== outfitId) }));
    const { error } = await deleteOutfit(outfitId);
    if (error) {
      console.error('deleteOutfit error:', error);
    }
  },

  toggleFavorite: async (outfitId: string, isFavorite: boolean) => {
    // Optimistic update
    set((state) => ({
      outfits: state.outfits.map((o) =>
        o.id === outfitId ? { ...o, is_favorite: isFavorite } : o
      ),
    }));
    await toggleOutfitFavorite(outfitId, isFavorite);
  },

  reset: () => set({ outfits: [], error: null }),
}));
