import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { getWardrobeItem, updateWardrobeItem, deleteWardrobeItem } from '../../lib/supabase';
import { useWardrobeStore } from '../../stores/wardrobeStore';
import {
  Colors, Typography, Spacing, BorderRadius, Gradients, Shadows,
  FORMALITY_LABELS, SEASON_LABELS,
} from '../../lib/constants';
import type { WardrobeItem } from '../../types';
import { SkeletonBox } from '../../components/Skeleton';

const PATTERN_EMOJI: Record<string, string> = {
  plain: '⬜',
  striped: '〰️',
  checked: '🔲',
  floral: '🌸',
  graphic: '🎨',
  animal_print: '🐆',
  abstract: '🌀',
};

export default function ItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<WardrobeItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { updateItem, removeItem, toggleFavorite } = useWardrobeStore();

  useEffect(() => {
    loadItem();
  }, [id]);

  const loadItem = async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const { data } = await getWardrobeItem(id);
      setItem(data as WardrobeItem);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFavorite = async () => {
    if (!item) return;
    const newValue = !item.is_favorite;
    setItem({ ...item, is_favorite: newValue });
    toggleFavorite(item.id);
    await updateWardrobeItem(item.id, { is_favorite: newValue });
  };

  const handleDelete = async () => {
    Alert.alert('Delete Item', 'Remove this item from your wardrobe?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!item) return;
          await deleteWardrobeItem(item.id);
          removeItem(item.id);
          router.back();
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <View style={styles.imageSkeletonContainer}>
          <SkeletonBox width="100%" height={420} borderRadius={0} />
        </View>
        <View style={{ padding: Spacing.xl, gap: Spacing.lg }}>
          <SkeletonBox width="60%" height={28} />
          <SkeletonBox width="100%" height={16} />
          <SkeletonBox width="100%" height={100} borderRadius={12} />
          <SkeletonBox width="100%" height={80} borderRadius={12} />
        </View>
      </View>
    );
  }

  if (!item) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.notFoundText}>Item not found</Text>
      </View>
    );
  }

  const formality = item.formality ?? 3;
  const formalityLabel = FORMALITY_LABELS[formality] ?? 'Smart Casual';
  const seasonLabel = SEASON_LABELS[item.season ?? 'all_season'] ?? 'All Season';

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Image */}
        <Animated.View entering={FadeIn.duration(400)} style={styles.imageContainer}>
          <Image
            source={{ uri: item.clean_image_url ?? item.image_url }}
            style={styles.image}
            resizeMode="contain"
          />
          <LinearGradient
            colors={['rgba(13,13,26,0.8)', 'transparent', 'transparent', 'rgba(13,13,26,0.95)']}
            style={StyleSheet.absoluteFill}
          />
          {/* Top actions */}
          <View style={styles.topActions}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.back()}>
              <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.topRight}>
              <TouchableOpacity style={styles.actionBtn} onPress={handleFavorite}>
                <Ionicons
                  name={item.is_favorite ? 'heart' : 'heart-outline'}
                  size={22}
                  color={item.is_favorite ? Colors.accent : Colors.textPrimary}
                />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, styles.deleteBtn]} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={20} color={Colors.error} />
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>

        {/* Content */}
        <Animated.View entering={FadeInUp.delay(100).duration(400)} style={styles.content}>
          {/* Title */}
          <View style={styles.titleRow}>
            <View>
              <Text style={styles.category}>{item.category ?? 'Clothing Item'}</Text>
              {item.subcategory && (
                <Text style={styles.subcategory}>{item.subcategory}</Text>
              )}
            </View>
            {item.ai_confidence !== undefined && (
              <View style={styles.confidenceBadge}>
                <Text style={styles.confidenceText}>
                  {Math.round((item.ai_confidence ?? 0) * 100)}% sure
                </Text>
              </View>
            )}
          </View>

          {/* Colors */}
          {item.colors && item.colors.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Colors</Text>
              <View style={styles.colorsRow}>
                {item.colors.map((color, i) => (
                  <View key={i} style={styles.colorItem}>
                    <View style={[styles.colorSwatch, { backgroundColor: color.hex }]} />
                    <Text style={styles.colorName}>{color.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Attributes grid */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Details</Text>
            <View style={styles.attrGrid}>
              <AttrCard
                icon="🎨"
                label="Pattern"
                value={`${PATTERN_EMOJI[item.pattern ?? 'plain'] ?? ''} ${item.pattern ?? 'plain'}`}
              />
              <AttrCard
                icon="🧵"
                label="Material"
                value={item.material ?? 'Unknown'}
              />
              <AttrCard
                icon="📅"
                label="Season"
                value={seasonLabel}
              />
              <AttrCard
                icon="👔"
                label="Formality"
                value={formalityLabel}
              />
            </View>
          </View>

          {/* Formality meter */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Formality Level</Text>
            <View style={styles.formalityMeter}>
              {[1, 2, 3, 4, 5].map((level) => (
                <View
                  key={level}
                  style={[
                    styles.formalitySegment,
                    level <= formality && { backgroundColor: Colors.formalityColors[formality - 1] },
                  ]}
                />
              ))}
            </View>
            <View style={styles.formalityLabels}>
              <Text style={styles.formalityMin}>Lounge</Text>
              <Text style={styles.formalityValue}>{formalityLabel}</Text>
              <Text style={styles.formalityMax}>Formal</Text>
            </View>
          </View>

          {/* Wear stats */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Wear Stats</Text>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statNum}>{item.times_worn}</Text>
                <Text style={styles.statLbl}>Times worn</Text>
              </View>
              {item.last_worn_at && (
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>
                    {new Date(item.last_worn_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </Text>
                  <Text style={styles.statLbl}>Last worn</Text>
                </View>
              )}
              {item.purchase_price && (
                <View style={styles.statBox}>
                  <Text style={styles.statNum}>
                    ${(item.purchase_price / Math.max(item.times_worn, 1)).toFixed(0)}
                  </Text>
                  <Text style={styles.statLbl}>Cost/wear</Text>
                </View>
              )}
            </View>
          </View>

          {/* Mark as Worn */}
          <TouchableOpacity
            style={styles.wornBtn}
            activeOpacity={0.85}
            onPress={async () => {
              if (!item) return;
              const newCount = item.times_worn + 1;
              const now = new Date().toISOString();
              setItem({ ...item, times_worn: newCount, last_worn_at: now });
              updateItem(item.id, { times_worn: newCount, last_worn_at: now });
              await updateWardrobeItem(item.id, { times_worn: newCount, last_worn_at: now });
            }}
          >
            <Ionicons name="checkmark-circle-outline" size={20} color={Colors.success} />
            <Text style={styles.wornBtnText}>Mark as Worn Today</Text>
          </TouchableOpacity>

          {/* Find outfits button */}
          <TouchableOpacity style={styles.outfitBtn} activeOpacity={0.85}>
            <LinearGradient colors={Gradients.primary} style={styles.outfitBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Ionicons name="sparkles" size={18} color="#fff" />
              <Text style={styles.outfitBtnText}>Find Outfits with This Item</Text>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

function AttrCard({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.attrCard}>
      <Text style={styles.attrIcon}>{icon}</Text>
      <Text style={styles.attrLabel}>{label}</Text>
      <Text style={styles.attrValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  loadingContainer: { flex: 1, backgroundColor: Colors.bg },
  imageSkeletonContainer: { width: '100%' },
  notFoundText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
  },
  imageContainer: { height: 420, backgroundColor: Colors.bgCard },
  image: { width: '100%', height: '100%' },
  topActions: {
    position: 'absolute',
    top: 16,
    left: Spacing.lg,
    right: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topRight: { flexDirection: 'row', gap: Spacing.sm },
  actionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtn: { backgroundColor: 'rgba(224, 92, 92, 0.2)' },
  content: { padding: Spacing.xl },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xl,
  },
  category: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
  },
  subcategory: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  confidenceBadge: {
    backgroundColor: `${Colors.success}20`,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
  },
  confidenceText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.xs,
    color: Colors.success,
  },
  section: { marginBottom: Spacing.xl },
  sectionLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: Spacing.md,
  },
  colorsRow: { flexDirection: 'row', gap: Spacing.lg },
  colorItem: { alignItems: 'center', gap: Spacing.xs },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  colorName: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    textTransform: 'capitalize',
  },
  attrGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  attrCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  attrIcon: { fontSize: 20, marginBottom: Spacing.xs },
  attrLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginBottom: 2,
  },
  attrValue: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
  },
  formalityMeter: { flexDirection: 'row', gap: 4, height: 8 },
  formalitySegment: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.bgElevated,
  },
  formalityLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  formalityMin: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },
  formalityValue: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  formalityMax: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },
  statsRow: { flexDirection: 'row', gap: Spacing.md },
  statBox: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statNum: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
  },
  statLbl: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  outfitBtn: { borderRadius: BorderRadius.md, overflow: 'hidden', marginTop: Spacing.sm },
  wornBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    height: 48,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: `${Colors.success}40`,
    backgroundColor: `${Colors.success}10`,
    marginBottom: Spacing.md,
  },
  wornBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.success,
  },
  outfitBtnGradient: {
    height: 54,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  outfitBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
});
