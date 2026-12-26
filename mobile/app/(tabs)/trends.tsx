import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { getTrends } from '../../lib/api';
import { Colors, Typography, Spacing, BorderRadius, Gradients } from '../../lib/constants';
import type { TrendItem } from '../../types';
import { SkeletonCard, SkeletonBox } from '../../components/Skeleton';

const CATEGORIES = [
  { id: 'styles',      label: 'Styles',      icon: '✨' },
  { id: 'tops',        label: 'Tops',         icon: '👕' },
  { id: 'bottoms',     label: 'Bottoms',      icon: '👖' },
  { id: 'outerwear',   label: 'Outerwear',    icon: '🧥' },
  { id: 'footwear',    label: 'Footwear',     icon: '👟' },
  { id: 'accessories', label: 'Accessories',  icon: '👜' },
];

function TrendBar({ score, trend }: { score: number; trend: string }) {
  const barWidth = `${score}%` as const;
  const color = trend === 'rising' ? Colors.success : trend === 'falling' ? Colors.error : Colors.primary;
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: barWidth as any, backgroundColor: color }]} />
    </View>
  );
}

function TrendCard({ item, rank, index }: { item: TrendItem; rank: number; index: number }) {
  const trendIcon = item.trend === 'rising' ? '↑' : item.trend === 'falling' ? '↓' : '→';
  const trendColor = item.trend === 'rising' ? Colors.success : item.trend === 'falling' ? Colors.error : Colors.textMuted;

  return (
    <Animated.View entering={FadeIn.delay(index * 80).duration(400)}>
      <View style={styles.trendCard}>
        <View style={styles.trendRankBadge}>
          <Text style={styles.trendRank}>#{rank}</Text>
        </View>
        <View style={styles.trendInfo}>
          <View style={styles.trendRow}>
            <Text style={styles.trendKeyword}>{item.keyword}</Text>
            <Text style={[styles.trendArrow, { color: trendColor }]}>
              {trendIcon} {item.avg_score.toFixed(0)}
            </Text>
          </View>
          <TrendBar score={item.avg_score} trend={item.trend} />
          <Text style={[styles.trendLabel, { color: trendColor }]}>
            {item.trend.charAt(0).toUpperCase() + item.trend.slice(1)} trend
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

export default function TrendsScreen() {
  const [selectedCategory, setSelectedCategory] = useState('styles');
  const [trends, setTrends] = useState<TrendItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetchTrends();
  }, [selectedCategory]);

  const fetchTrends = async () => {
    setIsLoading(true);
    try {
      const result = await getTrends(selectedCategory, 'US');
      if (result.success && result.trends) {
        setTrends(result.trends);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Header */}
        <Animated.View entering={FadeInDown.duration(400)} style={styles.header}>
          <Text style={styles.headerTitle}>Fashion Trends</Text>
          <Text style={styles.headerSubtitle}>Google Trends · Last 7 days</Text>
        </Animated.View>

        {/* Hero gradient banner */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          <LinearGradient colors={Gradients.hero} style={styles.heroBanner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            <Ionicons name="trending-up" size={28} color="rgba(255,255,255,0.8)" />
            <View>
              <Text style={styles.heroText}>What’s hot right now</Text>
              <Text style={styles.heroSub}>Powered by Google Trends data</Text>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Category selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setSelectedCategory(cat.id)}
                activeOpacity={0.8}
              >
                {active && (
                  <LinearGradient colors={Gradients.primary} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
                )}
                <Text style={styles.catIcon}>{cat.icon}</Text>
                <Text style={[styles.catLabel, active && styles.catLabelActive]}>{cat.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Trends list */}
        <View style={styles.trendsSection}>
          <Text style={styles.sectionTitle}>
            Trending in {CATEGORIES.find((c) => c.id === selectedCategory)?.label ?? 'Fashion'}
          </Text>

          {isLoading ? (
            <View style={styles.skeletonList}>
              {Array.from({ length: 6 }).map((_, i) => (
                <View key={i} style={styles.trendSkeletonRow}>
                  <SkeletonBox width={36} height={36} borderRadius={18} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <SkeletonBox width="70%" height={14} />
                    <SkeletonBox width="100%" height={4} borderRadius={2} />
                    <SkeletonBox width="40%" height={10} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            trends.map((trend, index) => (
              <TrendCard key={trend.keyword} item={trend} rank={index + 1} index={index} />
            ))
          )}
        </View>

        {/* Disclaimer */}
        <Text style={styles.disclaimer}>
          Data from Google Trends, updated every 6 hours. Represents relative search interest (0–100).
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  scroll: { padding: Spacing.xl, paddingBottom: 100 },
  header: { marginBottom: Spacing.xl },
  headerTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['2xl'],
    color: Colors.textPrimary,
  },
  headerSubtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    marginTop: 2,
  },
  heroBanner: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  heroText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: '#fff',
  },
  heroSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 2,
  },
  catScroll: { marginHorizontal: -Spacing.xl, paddingHorizontal: Spacing.xl, marginBottom: Spacing.xl },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: Spacing.sm,
    overflow: 'hidden',
  },
  catChipActive: { borderColor: Colors.primary },
  catIcon: { fontSize: 14 },
  catLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  catLabelActive: { color: '#fff' },
  trendsSection: { gap: Spacing.md },
  sectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  trendCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  trendRankBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: `${Colors.primary}20`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trendRank: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xs,
    color: Colors.primaryLight,
  },
  trendInfo: { flex: 1 },
  trendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  trendKeyword: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
    flex: 1,
  },
  trendArrow: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
  },
  barTrack: {
    height: 4,
    backgroundColor: Colors.bgElevated,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: Spacing.xs,
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
  },
  trendLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
  },
  skeletonList: { gap: Spacing.md },
  trendSkeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  disclaimer: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: Spacing.xl,
    lineHeight: 18,
  },
});

