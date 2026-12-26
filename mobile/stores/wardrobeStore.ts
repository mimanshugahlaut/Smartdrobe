import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWardrobeItems } from '../lib/supabase';
import type { WardrobeItem, FilterCategory, SortOption } from '../types';

const CATEGORY_MAP: Record<FilterCategory, string[]> = {
  All: [],
  Tops: ['shirt', 't-shirt', 'sweater', 'hoodie', 'blouse', 'vest', 'cardigan'],
  Bottoms: ['trousers', 'jeans', 'skirt', 'shorts', 'leggings', 'chinos'],
  Outerwear: ['jacket', 'coat', 'blazer'],
  Shoes: ['shoe', 'boot', 'sneaker', 'sandal', 'loafer'],
  Accessories: ['hat', 'bag', 'belt', 'glasses', 'glove', 'sock'],
  Dresses: ['dress', 'jumpsuit'],
};

interface WardrobeState {
  items: WardrobeItem[];
  filteredItems: WardrobeItem[];
  isLoading: boolean;
  error: string | null;
  activeFilter: FilterCategory;
  activeSort: SortOption;

  // Actions
  fetchItems: (userId: string) => Promise<void>;
  addItem: (item: WardrobeItem) => void;
  updateItem: (id: string, updates: Partial<WardrobeItem>) => void;
  removeItem: (id: string) => void;
  setFilter: (filter: FilterCategory) => void;
  setSort: (sort: SortOption) => void;
  toggleFavorite: (id: string) => void;
  reset: () => void;
}

function applyFilterAndSort(
  items: WardrobeItem[],
  filter: FilterCategory,
  sort: SortOption
): WardrobeItem[] {
  let result = [...items];

  // Filter
  if (filter !== 'All') {
    const allowedCategories = CATEGORY_MAP[filter];
    result = result.filter((i) =>
      allowedCategories.some((c) => i.category?.toLowerCase().includes(c))
    );
  }

  // Sort
  switch (sort) {
    case 'recent':
      result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      break;
    case 'most_worn':
      result.sort((a, b) => b.times_worn - a.times_worn);
      break;
    case 'formality':
      result.sort((a, b) => (b.formality ?? 3) - (a.formality ?? 3));
      break;
    case 'season':
      result.sort((a, b) => (a.season ?? '').localeCompare(b.season ?? ''));
      break;
    case 'color':
      result.sort((a, b) => (a.colors[0]?.name ?? '').localeCompare(b.colors[0]?.name ?? ''));
      break;
  }

  return result;
}

export const useWardrobeStore = create<WardrobeState>()(
  persist(
    (set, get) => ({
      items: [],
      filteredItems: [],
      isLoading: false,
      error: null,
      activeFilter: 'All',
      activeSort: 'recent',

      fetchItems: async (userId: string) => {
        set({ isLoading: get().items.length === 0, error: null });
        try {
          const { data, error } = await getWardrobeItems(userId);
          if (error) throw new Error(error.message);
          const items = (data as WardrobeItem[]) ?? [];
          const { activeFilter, activeSort } = get();
          set({
            items,
            filteredItems: applyFilterAndSort(items, activeFilter, activeSort),
            isLoading: false,
          });
        } catch (err) {
          set({
            error: err instanceof Error ? err.message : 'Failed to load wardrobe',
            isLoading: false,
          });
        }
      },

      addItem: (item) => {
        set((state) => {
          const items = [item, ...state.items];
          return {
            items,
            filteredItems: applyFilterAndSort(items, state.activeFilter, state.activeSort),
          };
        });
      },

      updateItem: (id, updates) => {
        set((state) => {
          const items = state.items.map((i) => (i.id === id ? { ...i, ...updates } : i));
          return {
            items,
            filteredItems: applyFilterAndSort(items, state.activeFilter, state.activeSort),
          };
        });
      },

      removeItem: (id) => {
        set((state) => {
          const items = state.items.filter((i) => i.id !== id);
          return {
            items,
            filteredItems: applyFilterAndSort(items, state.activeFilter, state.activeSort),
          };
        });
      },

      setFilter: (filter) => {
        set((state) => ({
          activeFilter: filter,
          filteredItems: applyFilterAndSort(state.items, filter, state.activeSort),
        }));
      },

      setSort: (sort) => {
        set((state) => ({
          activeSort: sort,
          filteredItems: applyFilterAndSort(state.items, state.activeFilter, sort),
        }));
      },

      toggleFavorite: (id) => {
        set((state) => {
          const items = state.items.map((i) =>
            i.id === id ? { ...i, is_favorite: !i.is_favorite } : i
          );
          return {
            items,
            filteredItems: applyFilterAndSort(items, state.activeFilter, state.activeSort),
          };
        });
      },

      reset: () => {
        set({ items: [], filteredItems: [], error: null });
      },
    }),
    {
      name: 'smartdrobe-wardrobe-cache',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        items: state.items,
        activeFilter: state.activeFilter,
        activeSort: state.activeSort,
      }) as unknown as WardrobeState,
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.filteredItems = applyFilterAndSort(
            state.items ?? [],
            state.activeFilter ?? 'All',
            state.activeSort ?? 'recent'
          );
        }
      },
    }
  )
);
