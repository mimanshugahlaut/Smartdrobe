// SmartDrobe — Core TypeScript types

export interface ColorInfo {
  hex: string;
  name: string;
  rgb: [number, number, number];
}

export interface WardrobeItem {
  id: string;
  user_id: string;
  image_url: string;
  clean_image_url?: string;
  category?: string;
  subcategory?: string;
  colors: ColorInfo[];
  pattern?: string;
  material?: string;
  formality?: number;          // 1–5
  season?: string;
  ai_confidence?: number;
  brand?: string;
  purchase_price?: number;
  purchase_date?: string;
  notes?: string;
  times_worn: number;
  last_worn_at?: string;
  is_favorite: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface OutfitItem {
  id: string;
  outfit_id: string;
  item_id: string;
  position: 'top' | 'bottom' | 'shoes' | 'outerwear' | 'accessory' | 'full_body';
  wardrobe_items?: WardrobeItem;
}

export interface Outfit {
  id: string;
  user_id: string;
  name?: string;
  occasion?: string;
  season?: string;
  compatibility_score: number;
  weather_suitability: number;
  overall_score: number;
  times_worn: number;
  last_worn_at?: string;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
  outfit_items?: OutfitItem[];
}

export interface Profile {
  id: string;
  display_name?: string;
  avatar_url?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  style_preferences: string[];
  onboarding_complete: boolean;
  created_at: string;
  updated_at: string;
}

export interface GarmentAnalysis {
  category: string;
  subcategory?: string;
  colors: ColorInfo[];
  pattern: string;
  material: string;
  formality: number;
  season: string;
  clean_image_base64?: string;
  confidence: number;
}

export interface WeatherData {
  temp_c: number;
  feels_like_c: number;
  condition: string;
  description: string;
  humidity: number;
  wind_speed_ms: number;
  city: string;
  season_suggestion: string;
  clothing_advice: string;
}

export interface OutfitSuggestion {
  items: {
    item_id: string;
    image_url: string;
    category: string;
    position: string;
  }[];
  compatibility_score: number;
  weather_suitability: number;
  occasion_match: number;
  overall_score: number;
  reasoning: string;
}

export interface TrendItem {
  keyword: string;
  avg_score: number;
  trend: 'rising' | 'stable' | 'falling';
  weekly_scores: number[];
}

export type FilterCategory =
  | 'All'
  | 'Tops'
  | 'Bottoms'
  | 'Outerwear'
  | 'Shoes'
  | 'Accessories'
  | 'Dresses';

export type SortOption = 'recent' | 'color' | 'season' | 'most_worn' | 'formality';

export type Occasion = 'casual' | 'work' | 'date' | 'gym' | 'formal';
