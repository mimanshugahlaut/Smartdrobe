import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import Animated, { FadeIn, FadeInDown, SlideInRight, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useAuthStore } from '../../stores/authStore';
import { useWardrobeStore } from '../../stores/wardrobeStore';
import { useOutfitStore } from '../../stores/outfitStore';
import { getWeather, suggestOutfit } from '../../lib/api';
import { Colors, Typography, Spacing, BorderRadius, Gradients, Shadows } from '../../lib/constants';
import type { Occasion, WeatherData, OutfitSuggestion, Outfit } from '../../types';
import { SkeletonBox, SkeletonText } from '../../components/Skeleton';
import ShareOutfitCard from '../../components/ShareOutfitCard';

const OCCASIONS: { id: Occasion; label: string; icon: string }[] = [
  { id: 'casual',  label: 'Casual',  icon: '☀️' },
  { id: 'work',    label: 'Work',    icon: '💼' },
  { id: 'date',    label: 'Date',    icon: '🌹' },
  { id: 'gym',     label: 'Gym',     icon: '💪' },
  { id: 'formal',  label: 'Formal',  icon: '🎩' },
];

const WEATHER_ICONS: Record<string, string> = {
  Clear:        '☀️',
  Clouds:       '☁️',
  Rain:         '🌧️',
  Drizzle:      '🌦️',
  Thunderstorm: '⛈️',
  Snow:         '❄️',
  Mist:         '🌫️',
  Fog:          '🌫️',
  Haze:         '🌫️',
};

export default function OutfitsScreen() {
  const { user } = useAuthStore();
  const { items } = useWardrobeStore();
  const { outfits, fetchOutfits, saveOutfit, wearOutfit, removeOutfit } = useOutfitStore();

  const [selectedOccasion, setSelectedOccasion] = useState<Occasion>('casual');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [suggestions, setSuggestions] = useState<OutfitSuggestion[]>([]);
  const [generating, setGenerating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);

  // Save/Wear action states — keyed by suggestion index
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [savedIdxSet, setSavedIdxSet] = useState<Set<number>>(new Set());
  const [wearingIdx, setWearingIdx] = useState<number | null>(null);

  // Swap-item modal state
  const [swapModal, setSwapModal] = useState<{
    visible: boolean;
    suggestionIdx: number;
    itemIdx: number;
    position: string;
  } | null>(null);

  // Share state
  const [sharingIdx, setSharingIdx] = useState<number | null>(null);
  const shareCardRefs = useRef<(View | null)[]>([]);

  useEffect(() => {
    fetchWeather();
    if (user?.id) fetchOutfits(user.id);
  }, [user?.id]);

  const fetchWeather = async () => {
    setWeatherLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        // Fall back to a default location (London)
        const result = await getWeather(51.5074, -0.1278);
        if (result.success && result.data) {
          setWeather(result.data);
          setCoords({ lat: 51.5074, lon: -0.1278 });
        }
        return;
      }
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = location.coords;
      setCoords({ lat: latitude, lon: longitude });

      const result = await getWeather(latitude, longitude);
      if (result.success && result.data) {
        setWeather(result.data);
      } else {
        // Fallback mock if backend unreachable
        setWeather({
          temp_c: 22,
          feels_like_c: 20,
          condition: 'Clear',
          description: 'clear sky',
          humidity: 55,
          wind_speed_ms: 2,
          city: 'Your City',
          season_suggestion: 'summer',
          clothing_advice: 'Warm — light breathable fabrics recommended',
        });
      }
    } catch {
      setWeather({
        temp_c: 20,
        feels_like_c: 18,
        condition: 'Clouds',
        description: 'overcast',
        humidity: 60,
        wind_speed_ms: 3,
        city: 'Your City',
        season_suggestion: 'spring_autumn',
        clothing_advice: 'Mild — layers recommended',
      });
    } finally {
      setWeatherLoading(false);
    }
  };

  const generateOutfit = async () => {
    if (!user || items.length < 2) return;

    setGenerating(true);
    setSuggestions([]);

    try {
      const result = await suggestOutfit({
        userId: user.id,
        itemIds: items.map((i) => i.id),
        latitude: coords?.lat,
        longitude: coords?.lon,
        occasion: selectedOccasion,
      });

      if (result.success && result.suggestions && result.suggestions.length > 0) {
        setSuggestions(result.suggestions);
        // Update weather from suggestion response if available
        if (result.weather_context) {
          setWeather(result.weather_context);
        }
      } else {
        // Fallback: generate a local random combination
        const tops = items.filter((i) =>
          ['shirt', 't-shirt', 'sweater', 'jacket', 'blazer', 'hoodie', 'blouse'].includes(i.category ?? '')
        );
        const bottoms = items.filter((i) =>
          ['trousers', 'jeans', 'skirt', 'shorts'].includes(i.category ?? '')
        );
        if (tops.length && bottoms.length) {
          const randomTop = tops[Math.floor(Math.random() * tops.length)];
          const randomBottom = bottoms[Math.floor(Math.random() * bottoms.length)];
          setSuggestions([{
            items: [
              { item_id: randomTop.id, image_url: randomTop.image_url, category: randomTop.category ?? 'top', position: 'top' },
              { item_id: randomBottom.id, image_url: randomBottom.image_url, category: randomBottom.category ?? 'bottom', position: 'bottom' },
            ],
            compatibility_score: 0.7 + Math.random() * 0.25,
            weather_suitability: 0.6 + Math.random() * 0.3,
            occasion_match: 0.7 + Math.random() * 0.2,
            overall_score: 0.7 + Math.random() * 0.2,
            reasoning: `Nice ${selectedOccasion} combination for ${weather?.condition?.toLowerCase() ?? 'today'}'s weather.`,
          }]);
        }
      }
    } finally {
      setGenerating(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      fetchWeather(),
      user?.id ? fetchOutfits(user.id) : Promise.resolve(),
    ]);
    setRefreshing(false);
  }, [user?.id]);

  const scorePercent = (score: number) => Math.round(score * 100);

  // ── Action handlers ──────────────────────────────────────────────────────

  const handleSave = async (suggestion: OutfitSuggestion, idx: number) => {
    if (!user?.id || savedIdxSet.has(idx)) return;
    setSavingIdx(idx);
    try {
      const result = await saveOutfit({
        userId: user.id,
        occasion: selectedOccasion,
        season: weather?.season_suggestion,
        compatibilityScore: suggestion.compatibility_score,
        weatherSuitability: suggestion.weather_suitability,
        overallScore: suggestion.overall_score,
        items: suggestion.items.map((i) => ({ item_id: i.item_id, position: i.position })),
      });
      if (result) {
        setSavedIdxSet((prev) => new Set([...prev, idx]));
      } else {
        Alert.alert('Error', 'Could not save outfit. Please try again.');
      }
    } finally {
      setSavingIdx(null);
    }
  };

  const handleWearToday = async (suggestion: OutfitSuggestion, idx: number) => {
    if (!user?.id) return;
    setWearingIdx(idx);
    try {
      // Save first if not already saved
      let outfitId: string | null = null;
      if (!savedIdxSet.has(idx)) {
        const result = await saveOutfit({
          userId: user.id,
          occasion: selectedOccasion,
          season: weather?.season_suggestion,
          compatibilityScore: suggestion.compatibility_score,
          weatherSuitability: suggestion.weather_suitability,
          overallScore: suggestion.overall_score,
          items: suggestion.items.map((i) => ({ item_id: i.item_id, position: i.position })),
        });
        if (result) {
          outfitId = result.id;
          setSavedIdxSet((prev) => new Set([...prev, idx]));
        }
      } else {
        // Find the saved outfit id — match by same item set
        const match = outfits.find((o) =>
          o.outfit_items?.length === suggestion.items.length &&
          suggestion.items.every((si) =>
            o.outfit_items?.some((oi) => oi.item_id === si.item_id)
          )
        );
        outfitId = match?.id ?? null;
      }

      if (outfitId) {
        await wearOutfit(
          outfitId,
          suggestion.items.map((i) => i.item_id),
          user.id,
          selectedOccasion
        );
      }
      Alert.alert('Logged! 🎉', 'This outfit has been logged to your wear history.');
    } finally {
      setWearingIdx(null);
    }
  };

  const handleSwap = (suggestionIdx: number, itemIdx: number, position: string) => {
    setSwapModal({ visible: true, suggestionIdx, itemIdx, position });
  };

  const handleSwapSelect = (newItemId: string) => {
    if (!swapModal) return;
    const { suggestionIdx, itemIdx } = swapModal;
    setSuggestions((prev) => {
      const next = prev.map((s, si) => {
        if (si !== suggestionIdx) return s;
        const newItems = s.items.map((item, ii) => {
          if (ii !== itemIdx) return item;
          const newWItem = items.find((wi) => wi.id === newItemId);
          return {
            ...item,
            item_id: newItemId,
            image_url: newWItem?.image_url ?? item.image_url,
            category: newWItem?.category ?? item.category,
          };
        });
        return { ...s, items: newItems };
      });
      return next;
    });
    // Reset saved state for this suggestion since items changed
    setSavedIdxSet((prev) => { const n = new Set(prev); n.delete(suggestionIdx); return n; });
    setSwapModal(null);
  };

  const handleDeleteSaved = (outfitId: string) => {
    Alert.alert('Delete Outfit', 'Remove this saved outfit?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeOutfit(outfitId) },
    ]);
  };

  const handleShare = async (suggestion: OutfitSuggestion, idx: number) => {
    setSharingIdx(idx);
    try {
      let captureRef: ((ref: View, opts?: object) => Promise<string>) | null = null;
      let Sharing: { isAvailableAsync: () => Promise<boolean>; shareAsync: (uri: string, opts?: object) => Promise<void> } | null = null;

      try {
        const viewShot = await import('react-native-view-shot');
        captureRef = viewShot.captureRef as any;
      } catch { /* package not installed */ }

      try {
        const SharingModule = await import('expo-sharing');
        Sharing = SharingModule as any;
      } catch { /* package not installed */ }

      const cardRef = shareCardRefs.current[idx];

      if (!captureRef || !Sharing || !cardRef) {
        Alert.alert(
          'Share Outfit',
          'Install expo-sharing and react-native-view-shot to enable sharing:\n\nnpm install expo-sharing react-native-view-shot',
          [{ text: 'OK' }]
        );
        return;
      }

      const uri = await captureRef(cardRef, { format: 'png', quality: 0.95 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png' });
      }
    } catch (err) {
      console.error('Share failed:', err);
      Alert.alert('Share failed', 'Could not share this outfit. Please try again.');
    } finally {
      setSharingIdx(null);
    }
  };

  // Pulse animation on generate button to draw attention when it's enabled
  const pulseScale = useSharedValue(1);
  useEffect(() => {
    if (items.length >= 2 && suggestions.length === 0 && !generating) {
      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.03, { duration: 800 }),
          withTiming(1.0, { duration: 800 }),
        ),
        -1,
        false
      );
    } else {
      pulseScale.value = 1;
    }
  }, [items.length, suggestions.length, generating]);
  const generateBtnStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulseScale.value }] }));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* Header */}
        <Animated.View entering={FadeInDown.duration(500)} style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Today's Outfit</Text>
            <Text style={styles.headerDate}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </Text>
          </View>
          <View style={styles.headerBtns}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/history')}>
              <Ionicons name="calendar-outline" size={20} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/builder')}>
              <Ionicons name="construct-outline" size={20} color={Colors.primary} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Weather Card */}
        <Animated.View entering={FadeInDown.delay(100).duration(500)}>
          <View style={styles.weatherCard}>
            <LinearGradient
              colors={weather?.temp_c && weather.temp_c > 25
                ? ['#F5A623', '#D4891E']
                : weather?.temp_c && weather.temp_c < 10
                  ? ['#5BA4CF', '#3A7BA8']
                  : ['#1E1E35', '#16213E']
              }
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            />
            {weatherLoading ? (
              <View style={styles.weatherLoading}>
                <ActivityIndicator color="#fff" />
                <Text style={styles.weatherLoadingText}>Getting weather...</Text>
              </View>
            ) : weather ? (
              <View style={styles.weatherContent}>
                <View style={styles.weatherLeft}>
                  <Text style={styles.weatherCity}>{weather.city}</Text>
                  <Text style={styles.weatherTemp}>{weather.temp_c}°</Text>
                  <Text style={styles.weatherFeels}>Feels like {weather.feels_like_c}°</Text>
                  <Text style={styles.weatherDesc}>{weather.description}</Text>
                </View>
                <View style={styles.weatherRight}>
                  <Text style={styles.weatherEmoji}>
                    {WEATHER_ICONS[weather.condition] ?? '🌤️'}
                  </Text>
                  <View style={styles.weatherStats}>
                    <View style={styles.weatherStat}>
                      <Ionicons name="water-outline" size={12} color="rgba(255,255,255,0.7)" />
                      <Text style={styles.weatherStatText}>{weather.humidity}%</Text>
                    </View>
                    <View style={styles.weatherStat}>
                      <Ionicons name="speedometer-outline" size={12} color="rgba(255,255,255,0.7)" />
                      <Text style={styles.weatherStatText}>{weather.wind_speed_ms}m/s</Text>
                    </View>
                  </View>
                </View>
              </View>
            ) : null}
            {weather && (
              <View style={styles.adviceBanner}>
                <Ionicons name="shirt-outline" size={14} color="rgba(255,255,255,0.9)" />
                <Text style={styles.adviceText}>{weather.clothing_advice}</Text>
              </View>
            )}
          </View>
        </Animated.View>

        {/* Occasion Selector */}
        <Animated.View entering={FadeInDown.delay(200).duration(500)}>
          <Text style={styles.sectionTitle}>What's the occasion?</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.occasionScroll}>
            {OCCASIONS.map((o) => {
              const active = selectedOccasion === o.id;
              return (
                <TouchableOpacity
                  key={o.id}
                  style={[styles.occasionChip, active && styles.occasionChipActive]}
                  onPress={() => { setSelectedOccasion(o.id); setSuggestions([]); }}
                  activeOpacity={0.8}
                >
                  {active && (
                    <LinearGradient colors={Gradients.primary} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
                  )}
                  <Text style={styles.occasionIcon}>{o.icon}</Text>
                  <Text style={[styles.occasionLabel, active && styles.occasionLabelActive]}>{o.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Animated.View>

        {/* Generate Button */}
        <Animated.View entering={FadeInDown.delay(300).duration(500)}>
          <Animated.View style={generateBtnStyle}>
            <TouchableOpacity
              style={[styles.generateBtn, items.length < 2 && styles.generateBtnDisabled]}
              onPress={generateOutfit}
              disabled={items.length < 2 || generating}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={items.length >= 2 ? Gradients.hero : ['#2A2A45', '#2A2A45']}
                style={styles.generateGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                {generating ? (
                  <>
                    <ActivityIndicator color="#fff" size="small" />
                    <Text style={styles.generateText}>Finding your look...</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="sparkles" size={18} color={items.length >= 2 ? '#fff' : Colors.textMuted} />
                    <Text style={[styles.generateText, items.length < 2 && { color: Colors.textMuted }]}>
                      Generate Outfit
                    </Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>

        {/* Suggestions */}
        {suggestions.map((suggestion, idx) => (
          <Animated.View key={idx} entering={FadeIn.delay(idx * 150).duration(400)}>
            <View style={styles.outfitCard}>
              <View style={styles.outfitHeader}>
                <View style={styles.outfitTitleRow}>
                  <Text style={styles.outfitTitle}>
                    {idx === 0 ? '✨ Best Match' : idx === 1 ? '🔥 Alternative' : '💡 Option ' + (idx + 1)}
                  </Text>
                  <View style={[
                    styles.scoreChip,
                    suggestion.overall_score >= 0.8 && styles.scoreChipHigh,
                    suggestion.overall_score >= 0.6 && suggestion.overall_score < 0.8 && styles.scoreChipMed,
                  ]}>
                    <Text style={styles.scoreText}>
                      {scorePercent(suggestion.overall_score)}% match
                    </Text>
                  </View>
                </View>

                {/* Score breakdown */}
                <View style={styles.scoreBreakdown}>
                  <ScorePill label="Style" score={suggestion.compatibility_score} />
                  <ScorePill label="Weather" score={suggestion.weather_suitability} />
                  <ScorePill label="Occasion" score={suggestion.occasion_match} />
                </View>
              </View>

              {/* Items row */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.itemsScroll}>
                {suggestion.items.map((item, i) => {
                  const wardrobeItem = items.find((wi) => wi.id === item.item_id);
                  const imageUrl = wardrobeItem?.clean_image_url ?? wardrobeItem?.image_url ?? item.image_url;
                  return (
                    <Animated.View key={item.item_id + i} entering={SlideInRight.delay(idx * 150 + i * 100).duration(300)}>
                      <TouchableOpacity
                        style={styles.outfitItem}
                        onLongPress={() => handleSwap(idx, i, item.position)}
                        activeOpacity={0.8}
                      >
                        <Image
                          source={{ uri: imageUrl }}
                          style={styles.outfitItemImage}
                          resizeMode="cover"
                        />
                        <View style={styles.positionBadge}>
                          <Text style={styles.positionText}>{item.position}</Text>
                        </View>
                        <Text style={styles.outfitItemCategory}>{item.category}</Text>
                        <View style={styles.swapHint}>
                          <Ionicons name="shuffle-outline" size={10} color="rgba(255,255,255,0.7)" />
                        </View>
                      </TouchableOpacity>
                    </Animated.View>
                  );
                })}
              </ScrollView>

              <Text style={styles.reasoningText}>{suggestion.reasoning}</Text>

              {/* Action buttons */}
              <View style={styles.outfitActions}>
                {/* Save */}
                <TouchableOpacity
                  style={styles.outfitActionBtn}
                  onPress={() => handleSave(suggestion, idx)}
                  disabled={savingIdx === idx || savedIdxSet.has(idx)}
                >
                  {savingIdx === idx ? (
                    <ActivityIndicator size="small" color={Colors.accent} />
                  ) : (
                    <Ionicons
                      name={savedIdxSet.has(idx) ? 'heart' : 'heart-outline'}
                      size={18}
                      color={savedIdxSet.has(idx) ? Colors.error : Colors.accent}
                    />
                  )}
                  <Text style={styles.actionBtnText}>
                    {savedIdxSet.has(idx) ? 'Saved' : 'Save'}
                  </Text>
                </TouchableOpacity>

                {/* Wear Today */}
                <TouchableOpacity
                  style={styles.outfitActionBtn}
                  onPress={() => handleWearToday(suggestion, idx)}
                  disabled={wearingIdx === idx}
                >
                  {wearingIdx === idx ? (
                    <ActivityIndicator size="small" color={Colors.success} />
                  ) : (
                    <Ionicons name="checkmark-circle-outline" size={18} color={Colors.success} />
                  )}
                  <Text style={styles.actionBtnText}>Wear Today</Text>
                </TouchableOpacity>

                {/* Swap Item — long-press any item above, or tap here to pick */}
                <TouchableOpacity
                  style={styles.outfitActionBtn}
                  onPress={() => {
                    // Show a quick picker: which item to swap?
                    const buttons = suggestion.items.map((item, i) => ({
                      text: `${item.position} (${item.category})`,
                      onPress: () => handleSwap(idx, i, item.position),
                    }));
                    buttons.push({ text: 'Cancel', onPress: () => {} });
                    Alert.alert('Swap which item?', 'Long-press an item directly, or pick below:', buttons as any);
                  }}
                >
                  <Ionicons name="shuffle-outline" size={18} color={Colors.info} />
                  <Text style={styles.actionBtnText}>Swap</Text>
                </TouchableOpacity>

                {/* Share */}
                <TouchableOpacity
                  style={styles.outfitActionBtn}
                  onPress={() => handleShare(suggestion, idx)}
                  disabled={sharingIdx === idx}
                >
                  {sharingIdx === idx ? (
                    <ActivityIndicator size="small" color={Colors.textSecondary} />
                  ) : (
                    <Ionicons name="share-outline" size={18} color={Colors.textSecondary} />
                  )}
                  <Text style={styles.actionBtnText}>Share</Text>
                </TouchableOpacity>
              </View>

              {/* Hidden ShareOutfitCard for capture — positioned off-screen */}
              <View style={styles.hiddenCard} pointerEvents="none">
                <ShareOutfitCard
                  ref={(ref) => { shareCardRefs.current[idx] = ref; }}
                  items={suggestion.items}
                  score={suggestion.overall_score}
                  occasion={selectedOccasion}
                  weatherDesc={weather ? `${weather.condition} · ${Math.round(weather.temp_c)}°C` : undefined}
                />
              </View>
            </View>
          </Animated.View>
        ))}

        {/* Saved Outfits Section */}
        {outfits.length > 0 && (
          <Animated.View entering={FadeInDown.delay(200).duration(500)}>
            <View style={styles.savedHeader}>
              <Text style={styles.sectionTitle}>Saved Outfits</Text>
              <TouchableOpacity onPress={() => router.push('/history')} style={styles.historyBtn}>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
                <Text style={styles.historyBtnText}>History</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.savedScroll}>
              {outfits.map((outfit) => {
                const outfitItems = outfit.outfit_items ?? [];
                const firstImages = outfitItems
                  .slice(0, 3)
                  .map((oi) => oi.wardrobe_items?.clean_image_url ?? oi.wardrobe_items?.image_url)
                  .filter(Boolean) as string[];
                return (
                  <TouchableOpacity
                    key={outfit.id}
                    style={styles.savedCard}
                    onLongPress={() => handleDeleteSaved(outfit.id)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.savedImgRow}>
                      {firstImages.length > 0 ? (
                        firstImages.map((uri, i) => (
                          <Image key={i} source={{ uri }} style={[
                            styles.savedImg,
                            i > 0 && { marginLeft: -16 },
                          ]} resizeMode="cover" />
                        ))
                      ) : (
                        <View style={[styles.savedImg, styles.savedImgPlaceholder]}>
                          <Ionicons name="shirt-outline" size={20} color={Colors.textMuted} />
                        </View>
                      )}
                    </View>
                    <Text style={styles.savedName} numberOfLines={1}>
                      {outfit.name ?? outfit.occasion ?? 'Outfit'}
                    </Text>
                    <View style={styles.savedScore}>
                      <Text style={styles.savedScoreText}>
                        {Math.round((outfit.overall_score ?? 0) * 100)}%
                      </Text>
                    </View>
                    {outfit.times_worn > 0 && (
                      <Text style={styles.savedWorn}>{outfit.times_worn}× worn</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Animated.View>
        )}

        {/* Empty hint */}
        {items.length < 2 && (
          <Animated.View entering={FadeIn.delay(400).duration(400)}>
            <View style={styles.emptyHint}>
              <Ionicons name="information-circle-outline" size={18} color={Colors.info} />
              <Text style={styles.emptyHintText}>
                Add at least 2 items to your wardrobe to get AI outfit suggestions
              </Text>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* Swap Item Modal */}
      <Modal
        visible={!!swapModal?.visible}
        transparent
        animationType="slide"
        onRequestClose={() => setSwapModal(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSwapModal(null)}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Swap {swapModal?.position ?? 'Item'}</Text>
            <Text style={styles.modalSub}>Choose a replacement from your wardrobe</Text>
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.swapGrid}>
                {items
                  .filter((wi) => {
                    if (!swapModal) return true;
                    const pos = swapModal.position;
                    const cat = (wi.category ?? '').toLowerCase();
                    if (pos === 'top')      return ['shirt','t-shirt','sweater','hoodie','blouse','vest','cardigan'].some((k) => cat.includes(k));
                    if (pos === 'bottom')   return ['trousers','jeans','skirt','shorts','leggings','chinos'].some((k) => cat.includes(k));
                    if (pos === 'shoes')    return ['shoe','boot','sneaker','sandal','loafer'].some((k) => cat.includes(k));
                    if (pos === 'outerwear') return ['jacket','coat','blazer'].some((k) => cat.includes(k));
                    return true;
                  })
                  .map((wi) => (
                    <TouchableOpacity
                      key={wi.id}
                      style={styles.swapItem}
                      onPress={() => handleSwapSelect(wi.id)}
                      activeOpacity={0.8}
                    >
                      <Image
                        source={{ uri: wi.clean_image_url ?? wi.image_url }}
                        style={styles.swapItemImg}
                        resizeMode="cover"
                      />
                      <Text style={styles.swapItemCat} numberOfLines={1}>{wi.category}</Text>
                    </TouchableOpacity>
                  ))
                }
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function ScorePill({ label, score }: { label: string; score: number }) {
  const percent = Math.round(score * 100);
  const color = percent >= 80 ? Colors.success : percent >= 60 ? Colors.warning : Colors.error;
  return (
    <View style={styles.scorePill}>
      <Text style={styles.scorePillLabel}>{label}</Text>
      <View style={styles.scorePillBarBg}>
        <View style={[styles.scorePillBar, { width: `${percent}%` as any, backgroundColor: color }]} />
      </View>
      <Text style={[styles.scorePillValue, { color }]}>{percent}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  scroll: { padding: Spacing.xl, paddingBottom: 100 },
  header: {
    marginBottom: Spacing.xl,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['2xl'],
    color: Colors.textPrimary,
  },
  headerDate: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    marginTop: 2,
  },
  // Weather card
  weatherCard: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    marginBottom: Spacing.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  weatherLoading: {
    padding: Spacing['2xl'],
    alignItems: 'center',
    gap: Spacing.sm,
  },
  weatherLoadingText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: 'rgba(255,255,255,0.7)',
  },
  weatherContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.xl,
    paddingBottom: Spacing.md,
  },
  weatherLeft: {},
  weatherCity: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  weatherTemp: {
    fontFamily: Typography.fontFamily.black,
    fontSize: 52,
    color: '#fff',
    lineHeight: 58,
  },
  weatherFeels: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.6)',
  },
  weatherDesc: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.5)',
    textTransform: 'capitalize',
    marginTop: 2,
  },
  weatherRight: { alignItems: 'flex-end' },
  weatherEmoji: { fontSize: 52 },
  weatherStats: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.sm },
  weatherStat: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  weatherStatText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.7)',
  },
  adviceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.2)',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  adviceText: {
    flex: 1,
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.9)',
  },
  // Occasion
  sectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  occasionScroll: { marginHorizontal: -Spacing.xl, paddingHorizontal: Spacing.xl, marginBottom: Spacing.xl },
  occasionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: Spacing.sm,
    overflow: 'hidden',
  },
  occasionChipActive: { borderColor: Colors.primary },
  occasionIcon: { fontSize: 16 },
  occasionLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  occasionLabelActive: { color: '#fff' },
  // Generate button
  generateBtn: { borderRadius: BorderRadius.md, overflow: 'hidden', marginBottom: Spacing.xl },
  generateBtnDisabled: { opacity: 0.6 },
  generateGradient: {
    height: 54,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  generateText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
  // Outfit card
  outfitCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
    ...Shadows.sm,
  },
  outfitHeader: { padding: Spacing.lg, paddingBottom: Spacing.md },
  outfitTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  outfitTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  scoreChip: {
    backgroundColor: `${Colors.textMuted}20`,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  scoreChipHigh: { backgroundColor: `${Colors.success}20` },
  scoreChipMed: { backgroundColor: `${Colors.warning}20` },
  scoreText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.xs,
    color: Colors.success,
  },
  scoreBreakdown: { flexDirection: 'row', gap: Spacing.md },
  scorePill: { flex: 1, gap: 3 },
  scorePillLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 10,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  scorePillBarBg: {
    height: 4,
    backgroundColor: Colors.bgElevated,
    borderRadius: 2,
    overflow: 'hidden',
  },
  scorePillBar: { height: '100%', borderRadius: 2 },
  scorePillValue: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 10,
  },
  // Outfit items
  itemsScroll: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
  outfitItem: { marginRight: Spacing.md, alignItems: 'center' },
  outfitItemImage: {
    width: 100,
    height: 130,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgElevated,
  },
  positionBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  swapHint: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: BorderRadius.full,
    padding: 3,
  },
  positionText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: 9,
    color: '#fff',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  outfitItemCategory: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
    textTransform: 'capitalize',
  },
  reasoningText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  // Action buttons
  outfitActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  outfitActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.md,
  },
  actionBtnText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  // Empty
  emptyHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: `${Colors.info}15`,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginTop: Spacing.sm,
  },
  emptyHintText: {
    flex: 1,
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.info,
  },
  // Header buttons
  headerBtns: { flexDirection: 'row', gap: Spacing.sm },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: `${Colors.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Saved outfits section
  savedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
    marginTop: Spacing.sm,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: `${Colors.primary}15`,
  },
  historyBtnText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.primary,
  },
  savedScroll: { marginHorizontal: -Spacing.xl, paddingHorizontal: Spacing.xl, marginBottom: Spacing.xl },
  savedCard: {
    width: 130,
    marginRight: Spacing.md,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    ...Shadows.sm,
  },
  savedImgRow: { flexDirection: 'row', marginBottom: Spacing.sm, height: 72 },
  savedImg: {
    width: 52,
    height: 72,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.bgElevated,
  },
  savedImgPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  savedName: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.xs,
    color: Colors.textPrimary,
    marginBottom: 3,
    textTransform: 'capitalize',
  },
  savedScore: {
    backgroundColor: `${Colors.success}20`,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  savedScoreText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 10,
    color: Colors.success,
  },
  savedWorn: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    marginTop: 3,
  },
  // Swap modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    paddingTop: Spacing.md,
    maxHeight: '70%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: Spacing.lg,
  },
  modalTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
    paddingHorizontal: Spacing.xl,
    textTransform: 'capitalize',
  },
  modalSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.lg,
    marginTop: 3,
  },
  modalScroll: { paddingHorizontal: Spacing.xl },
  swapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingBottom: Spacing['2xl'],
  },
  swapItem: {
    width: '30%',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  swapItemImg: {
    width: '100%',
    aspectRatio: 0.8,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgElevated,
  },
  swapItemCat: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 10,
    color: Colors.textMuted,
    textTransform: 'capitalize',
  },
  // Hidden card for share capture
  hiddenCard: {
    position: 'absolute',
    top: -9999,
    left: -9999,
    opacity: 0,
  },
});

