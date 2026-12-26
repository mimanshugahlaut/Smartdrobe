/**
 * preferencesStore — Zustand store for user style preferences (Phase 3).
 *
 * Syncs with the `user_preferences` Supabase table to personalize
 * outfit suggestions and wardrobe analysis.
 */
import { create } from 'zustand';
import { getUserPreferences, upsertUserPreferences } from '../lib/supabase';

export interface UserPreferences {
  user_id: string;
  preferred_styles: string[];
  avoided_styles: string[];
  preferred_colors: string[];
  avoided_colors: string[];
  body_type?: string;
  preferred_fit: string;
  daily_outfit_reminder: boolean;
  reminder_time: string;
  created_at?: string;
  updated_at?: string;
}

const DEFAULT_PREFERENCES: Omit<UserPreferences, 'user_id'> = {
  preferred_styles: ['casual'],
  avoided_styles: [],
  preferred_colors: [],
  avoided_colors: [],
  preferred_fit: 'regular',
  daily_outfit_reminder: true,
  reminder_time: '08:00:00',
};

interface PreferencesState {
  preferences: UserPreferences | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;

  fetchPreferences: (userId: string) => Promise<void>;
  upsertPreferences: (userId: string, updates: Partial<Omit<UserPreferences, 'user_id'>>) => Promise<boolean>;
  reset: () => void;
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: null,
  isLoading: false,
  isSaving: false,
  error: null,

  fetchPreferences: async (userId: string) => {
    set({ isLoading: true, error: null });
    try {
      const { data, error } = await getUserPreferences(userId);
      if (error) throw new Error(error.message);
      set({
        preferences: data
          ? (data as UserPreferences)
          : { user_id: userId, ...DEFAULT_PREFERENCES },
        isLoading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to load preferences',
        preferences: null,
        isLoading: false,
      });
    }
  },

  upsertPreferences: async (userId, updates) => {
    set({ isSaving: true, error: null });
    try {
      const { data, error } = await upsertUserPreferences(userId, updates);
      if (error) throw new Error(error.message);
      set({ preferences: data as UserPreferences, isSaving: false });
      return true;
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to save preferences',
        isSaving: false,
      });
      return false;
    }
  },

  reset: () => set({ preferences: null, error: null }),
}));
