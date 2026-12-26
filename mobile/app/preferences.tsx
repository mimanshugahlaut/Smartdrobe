/**
 * Preferences Editor Screen (Phase 3 — Feature 2)
 *
 * Allows users to set style preferences, color loves/avoids, fit,
 * and body type — all synced to user_preferences table in Supabase.
 * These drive personalized outfit suggestions.
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useAuthStore } from '../stores/authStore';
import { usePreferencesStore } from '../stores/preferencesStore';
import { Colors, Typography, Spacing, BorderRadius, Gradients, Shadows } from '../lib/constants';

// ─── Data ─────────────────────────────────────────────────────────────────────

const STYLE_OPTIONS = [
  { id: 'casual',      label: 'Casual',      emoji: '😎' },
  { id: 'formal',      label: 'Formal',      emoji: '🎩' },
  { id: 'streetwear',  label: 'Streetwear',  emoji: '🧢' },
  { id: 'minimalist',  label: 'Minimalist',  emoji: '⬜' },
  { id: 'bohemian',    label: 'Bohemian',    emoji: '🌸' },
  { id: 'sporty',      label: 'Sporty',      emoji: '🏃' },
  { id: 'vintage',     label: 'Vintage',     emoji: '🕰️' },
  { id: 'preppy',      label: 'Preppy',      emoji: '📚' },
  { id: 'business',    label: 'Business',    emoji: '💼' },
  { id: 'elegant',     label: 'Elegant',     emoji: '💎' },
];

const COLOR_OPTIONS = [
  { name: 'black',   hex: '#1C1C1C' },
  { name: 'white',   hex: '#F5F5F5' },
  { name: 'grey',    hex: '#9E9E9E' },
  { name: 'navy',    hex: '#1B3A6B' },
  { name: 'beige',   hex: '#D4B483' },
  { name: 'brown',   hex: '#795548' },
  { name: 'camel',   hex: '#C19A6B' },
  { name: 'red',     hex: '#D32F2F' },
  { name: 'pink',    hex: '#E91E8C' },
  { name: 'orange',  hex: '#FF6D00' },
  { name: 'yellow',  hex: '#FDD835' },
  { name: 'green',   hex: '#2E7D32' },
  { name: 'olive',   hex: '#827717' },
  { name: 'teal',    hex: '#00695C' },
  { name: 'blue',    hex: '#1565C0' },
  { name: 'purple',  hex: '#6A1B9A' },
  { name: 'lavender',hex: '#9C7BB5' },
  { name: 'burgundy',hex: '#880E4F' },
];

const FIT_OPTIONS = [
  { id: 'slim',      label: 'Slim Fit',     desc: 'Close to the body' },
  { id: 'regular',   label: 'Regular Fit',  desc: 'Standard comfort' },
  { id: 'oversized', label: 'Oversized',    desc: 'Relaxed & roomy' },
];

const BODY_TYPE_OPTIONS = [
  { id: 'slim',      label: 'Slim',      emoji: '🧍' },
  { id: 'athletic',  label: 'Athletic',  emoji: '💪' },
  { id: 'regular',   label: 'Regular',   emoji: '🙂' },
  { id: 'plus',      label: 'Plus',      emoji: '✨' },
  { id: 'tall',      label: 'Tall',      emoji: '📏' },
  { id: 'petite',    label: 'Petite',    emoji: '🌟' },
];

// ─── Components ───────────────────────────────────────────────────────────────

function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}
    </View>
  );
}

function StylePill({
  label,
  emoji,
  state,
  onPress,
}: {
  label: string;
  emoji: string;
  state: 'neutral' | 'liked' | 'avoided';
  onPress: () => void;
}) {
  const bg =
    state === 'liked'
      ? `${Colors.success}20`
      : state === 'avoided'
      ? `${Colors.error}20`
      : Colors.bgCard;
  const border =
    state === 'liked' ? Colors.success : state === 'avoided' ? Colors.error : Colors.border;
  const textColor =
    state === 'liked' ? Colors.success : state === 'avoided' ? Colors.error : Colors.textSecondary;

  return (
    <TouchableOpacity
      style={[styles.stylePill, { backgroundColor: bg, borderColor: border }]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={styles.pillEmoji}>{emoji}</Text>
      <Text style={[styles.pillLabel, { color: textColor }]}>{label}</Text>
      {state !== 'neutral' && (
        <Ionicons
          name={state === 'liked' ? 'heart' : 'close-circle'}
          size={12}
          color={textColor}
        />
      )}
    </TouchableOpacity>
  );
}

function ColorSwatch({
  name,
  hex,
  state,
  onPress,
}: {
  name: string;
  hex: string;
  state: 'neutral' | 'liked' | 'avoided';
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.swatchWrapper} onPress={onPress} activeOpacity={0.8}>
      <View
        style={[
          styles.swatch,
          { backgroundColor: hex },
          state === 'liked' && styles.swatchLiked,
          state === 'avoided' && styles.swatchAvoided,
        ]}
      >
        {state === 'liked' && (
          <Ionicons name="heart" size={14} color="#fff" />
        )}
        {state === 'avoided' && (
          <Ionicons name="close" size={14} color="#fff" />
        )}
      </View>
      <Text style={styles.swatchLabel} numberOfLines={1}>{name}</Text>
    </TouchableOpacity>
  );
}

// ─── Main Screen ───────────────────────────────────────────────────────────────

export default function PreferencesScreen() {
  const { user } = useAuthStore();
  const { preferences, isLoading, isSaving, fetchPreferences, upsertPreferences } =
    usePreferencesStore();

  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);
  const [avoidedStyles, setAvoidedStyles] = useState<string[]>([]);
  const [preferredColors, setPreferredColors] = useState<string[]>([]);
  const [avoidedColors, setAvoidedColors] = useState<string[]>([]);
  const [selectedFit, setSelectedFit] = useState<string>('regular');
  const [selectedBodyType, setSelectedBodyType] = useState<string | undefined>();
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (user?.id) fetchPreferences(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (preferences) {
      setPreferredStyles(preferences.preferred_styles ?? []);
      setAvoidedStyles(preferences.avoided_styles ?? []);
      setPreferredColors(preferences.preferred_colors ?? []);
      setAvoidedColors(preferences.avoided_colors ?? []);
      setSelectedFit(preferences.preferred_fit ?? 'regular');
      setSelectedBodyType(preferences.body_type);
    }
  }, [preferences]);

  const markChanged = () => setHasChanges(true);

  const getStyleState = (id: string): 'liked' | 'avoided' | 'neutral' => {
    if (preferredStyles.includes(id)) return 'liked';
    if (avoidedStyles.includes(id)) return 'avoided';
    return 'neutral';
  };

  const toggleStyle = (id: string) => {
    markChanged();
    const current = getStyleState(id);
    if (current === 'neutral') {
      setPreferredStyles((p) => [...p, id]);
    } else if (current === 'liked') {
      setPreferredStyles((p) => p.filter((s) => s !== id));
      setAvoidedStyles((p) => [...p, id]);
    } else {
      setAvoidedStyles((p) => p.filter((s) => s !== id));
    }
  };

  const getColorState = (name: string): 'liked' | 'avoided' | 'neutral' => {
    if (preferredColors.includes(name)) return 'liked';
    if (avoidedColors.includes(name)) return 'avoided';
    return 'neutral';
  };

  const toggleColor = (name: string) => {
    markChanged();
    const current = getColorState(name);
    if (current === 'neutral') {
      setPreferredColors((p) => [...p, name]);
    } else if (current === 'liked') {
      setPreferredColors((p) => p.filter((c) => c !== name));
      setAvoidedColors((p) => [...p, name]);
    } else {
      setAvoidedColors((p) => p.filter((c) => c !== name));
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;
    const success = await upsertPreferences(user.id, {
      preferred_styles: preferredStyles,
      avoided_styles: avoidedStyles,
      preferred_colors: preferredColors,
      avoided_colors: avoidedColors,
      preferred_fit: selectedFit,
      body_type: selectedBodyType,
    });
    if (success) {
      setHasChanges(false);
      Alert.alert('Saved', 'Your style preferences have been updated. Outfit suggestions will now be personalised!');
    } else {
      Alert.alert('Error', 'Failed to save preferences. Please try again.');
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Loading your preferences…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <Animated.View entering={FadeIn.duration(300)} style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Style Preferences</Text>
          <Text style={styles.headerSub}>Personalise your outfit suggestions</Text>
        </View>
        {hasChanges && (
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSave}
            disabled={isSaving}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>Save</Text>
            )}
          </TouchableOpacity>
        )}
      </Animated.View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* Style Preferences */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          <SectionHeader
            title="Your Style"
            subtitle="Tap once to love it ❤️ · Tap again to avoid ✗ · Tap once more to reset"
          />
          <View style={styles.pillGrid}>
            {STYLE_OPTIONS.map((opt) => (
              <StylePill
                key={opt.id}
                label={opt.label}
                emoji={opt.emoji}
                state={getStyleState(opt.id)}
                onPress={() => toggleStyle(opt.id)}
              />
            ))}
          </View>
        </Animated.View>

        {/* Color Preferences */}
        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <SectionHeader
            title="Your Colors"
            subtitle="Tap once to love ❤️ · Tap again to avoid ✗ · Tap once more to reset"
          />
          <View style={styles.colorGrid}>
            {COLOR_OPTIONS.map((c) => (
              <ColorSwatch
                key={c.name}
                name={c.name}
                hex={c.hex}
                state={getColorState(c.name)}
                onPress={() => toggleColor(c.name)}
              />
            ))}
          </View>
        </Animated.View>

        {/* Fit Preference */}
        <Animated.View entering={FadeInDown.delay(300).duration(400)}>
          <SectionHeader title="Preferred Fit" />
          <View style={styles.fitGrid}>
            {FIT_OPTIONS.map((opt) => {
              const active = selectedFit === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.fitCard, active && styles.fitCardActive]}
                  onPress={() => { setSelectedFit(opt.id); markChanged(); }}
                  activeOpacity={0.8}
                >
                  {active && (
                    <LinearGradient
                      colors={Gradients.primary}
                      style={StyleSheet.absoluteFill}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                    />
                  )}
                  <Text style={[styles.fitLabel, active && styles.fitLabelActive]}>{opt.label}</Text>
                  <Text style={[styles.fitDesc, active && { color: 'rgba(255,255,255,0.7)' }]}>{opt.desc}</Text>
                  {active && (
                    <View style={styles.fitCheck}>
                      <Ionicons name="checkmark" size={12} color="#fff" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>

        {/* Body Type */}
        <Animated.View entering={FadeInDown.delay(400).duration(400)}>
          <SectionHeader title="Body Type" subtitle="Optional — helps with fit recommendations" />
          <View style={styles.pillGrid}>
            {BODY_TYPE_OPTIONS.map((opt) => {
              const active = selectedBodyType === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.stylePill, active && { backgroundColor: `${Colors.primary}20`, borderColor: Colors.primary }]}
                  onPress={() => { setSelectedBodyType(active ? undefined : opt.id); markChanged(); }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.pillEmoji}>{opt.emoji}</Text>
                  <Text style={[styles.pillLabel, active && { color: Colors.primaryLight }]}>{opt.label}</Text>
                  {active && <Ionicons name="checkmark-circle" size={12} color={Colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>

        {/* Save button at bottom */}
        <Animated.View entering={FadeInDown.delay(500).duration(400)} style={styles.bottomSave}>
          <TouchableOpacity
            style={[styles.saveBtnFull, !hasChanges && { opacity: 0.5 }]}
            onPress={handleSave}
            disabled={!hasChanges || isSaving}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={Gradients.hero}
              style={styles.saveGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              {isSaving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
                  <Text style={styles.saveFullText}>
                    {hasChanges ? 'Save Preferences' : 'No Changes'}
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.lg },
  loadingText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.bgCard,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
  },
  headerSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },
  saveBtn: {
    marginLeft: 'auto',
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    minWidth: 60,
    alignItems: 'center',
  },
  saveBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: '#fff',
  },

  scroll: { padding: Spacing.xl, paddingBottom: 120 },

  sectionHeader: { marginBottom: Spacing.md, marginTop: Spacing.lg },
  sectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    marginBottom: 3,
  },
  sectionSubtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },

  // Style pills
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  stylePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillEmoji: { fontSize: 14 },
  pillLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    textTransform: 'capitalize',
  },

  // Color swatches
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  swatchWrapper: { alignItems: 'center', gap: 4, width: 50 },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swatchLiked: { borderColor: Colors.success, borderWidth: 3 },
  swatchAvoided: { borderColor: Colors.error, borderWidth: 3 },
  swatchLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    textTransform: 'capitalize',
    textAlign: 'center',
  },

  // Fit cards
  fitGrid: { flexDirection: 'row', gap: Spacing.md },
  fitCard: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    position: 'relative',
  },
  fitCardActive: { borderColor: Colors.primary },
  fitLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    marginBottom: 3,
  },
  fitLabelActive: { color: '#fff' },
  fitDesc: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },
  fitCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Bottom save
  bottomSave: { marginTop: Spacing['2xl'] },
  saveBtnFull: { borderRadius: BorderRadius.md, overflow: 'hidden' },
  saveGradient: {
    height: 56,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  saveFullText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
});
