import axios from 'axios';
import type { GarmentAnalysis, WeatherData, OutfitSuggestion, TrendItem } from '../types';

// Set your FastAPI backend URL here
// For local development: 'http://localhost:8000'
// For LAN testing on device: 'http://YOUR_LOCAL_IP:8000'
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

function extractErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = err.response?.data?.detail || err.response?.data?.error || err.response?.data?.message;
    if (serverMsg) return typeof serverMsg === 'string' ? serverMsg : JSON.stringify(serverMsg);
    if (err.code === 'ECONNABORTED') return 'Request timed out. Please try again.';
    if (err.message === 'Network Error') return 'Cannot reach server. Please check your internet connection or server status.';
  }
  return err instanceof Error ? err.message : fallback;
}

// ─── Garment Analysis ─────────────────────────────────────────────────────────

export async function analyzeGarment(imageUri: string): Promise<{
  success: boolean;
  analysis?: GarmentAnalysis;
  error?: string;
}> {
  try {
    const formData = new FormData();
    const fileName = imageUri.split('/').pop() ?? 'photo.jpg';
    formData.append('file', {
      uri: imageUri,
      name: fileName,
      type: 'image/jpeg',
    } as unknown as Blob);

    const response = await api.post('/analyze', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000, // Analysis takes longer
    });

    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Analysis failed');
    return { success: false, error: message };
  }
}

// ─── Outfits ──────────────────────────────────────────────────────────────────

export async function scoreOutfit(itemImageUrls: string[]): Promise<{
  success: boolean;
  compatibility_score?: number;
  breakdown?: Record<string, number>;
  error?: string;
}> {
  try {
    const response = await api.post('/outfits/score', {
      item_image_urls: itemImageUrls,
    });
    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Scoring failed');
    return { success: false, error: message };
  }
}

export async function suggestOutfit(params: {
  userId: string;
  itemIds: string[];
  latitude?: number;
  longitude?: number;
  occasion?: string;
}): Promise<{
  success: boolean;
  suggestions?: OutfitSuggestion[];
  weather_context?: WeatherData;
  error?: string;
}> {
  try {
    const response = await api.post('/outfits/suggest', {
      user_id: params.userId,
      item_ids: params.itemIds,
      latitude: params.latitude,
      longitude: params.longitude,
      occasion: params.occasion ?? 'casual',
    });
    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Suggestion failed');
    return { success: false, error: message };
  }
}

// ─── Virtual Try-On ───────────────────────────────────────────────────────────

export async function virtualTryOn(
  personImageUri: string,
  garmentImageUri: string
): Promise<{
  success: boolean;
  result_image_base64?: string;
  error?: string;
}> {
  try {
    const formData = new FormData();
    formData.append('person_image', {
      uri: personImageUri,
      name: 'person.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);
    formData.append('garment_image', {
      uri: garmentImageUri,
      name: 'garment.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);

    const response = await api.post('/tryon', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000, // Try-on can take up to 2 minutes
    });

    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Try-on failed');
    return { success: false, error: message };
  }
}

// ─── Trends ───────────────────────────────────────────────────────────────────

export async function getTrends(
  category: string = 'styles',
  region: string = 'US'
): Promise<{
  success: boolean;
  trends?: TrendItem[];
  category?: string;
  error?: string;
}> {
  try {
    const response = await api.get('/trends', {
      params: { category, region },
    });
    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Trends fetch failed');
    return { success: false, error: message };
  }
}

export async function getTrendCategories(): Promise<string[]> {
  try {
    const response = await api.get('/trends/categories');
    return response.data.categories ?? [];
  } catch {
    return ['tops', 'bottoms', 'outerwear', 'footwear', 'accessories', 'styles'];
  }
}

// ─── Weather ──────────────────────────────────────────────────────────────

export async function getWeather(latitude: number, longitude: number): Promise<{
  success: boolean;
  data?: WeatherData;
  error?: string;
}> {
  try {
    const response = await api.get('/weather', {
      params: { lat: latitude, lon: longitude },
    });
    if (response.data?.success) {
      return { success: true, data: response.data };
    }
    return { success: false, error: response.data?.error ?? 'Weather unavailable' };
  } catch (err) {
    const message = extractErrorMessage(err, 'Weather fetch failed');
    return { success: false, error: message };
  }
}

// ─── Health ───────────────────────────────────────────────────────────────

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const response = await api.get('/', { timeout: 5000 });
    return response.data?.status === 'ok';
  } catch {
    return false;
  }
}

// ─── Wardrobe Analysis ─────────────────────────────────────────────────

export interface GapCard {
  type: string;
  severity: 'high' | 'medium' | 'low';
  icon: string;
  title: string;
  description: string;
}

export async function getWardrobeAnalysis(userId: string): Promise<{
  success: boolean;
  gaps?: GapCard[];
  recommendations?: string[];
  summary?: string;
  score?: number;
  stats?: {
    total_items: number;
    unique_colors: number;
    category_breakdown: Record<string, number>;
    season_breakdown: Record<string, number>;
  };
  error?: string;
}> {
  try {
    const response = await api.post('/wardrobe/analysis', { user_id: userId });
    return response.data;
  } catch (err) {
    const message = extractErrorMessage(err, 'Analysis failed');
    return { success: false, error: message };
  }
}
