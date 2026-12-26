import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  Alert,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { useAuthStore } from '../../stores/authStore';
import { useWardrobeStore } from '../../stores/wardrobeStore';
import { signOut } from '../../lib/supabase';
import { getWardrobeAnalysis, GapCard } from '../../lib/api';
import {
  scheduleDailyOutfitReminder,
  cancelDailyOutfitReminder,
  isDailyReminderScheduled,
} from '../../lib/notifications';
import {
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  Gradients,
  FORMALITY_LABELS,
} from '../../lib/constants';
import type { WardrobeItem } from '../../types';

const { width } = Dimensions.get('window');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const CATEGORY_GROUPS: Record<string, string[]> = {
  Tops:       ['shirt', 't-shirt', 'sweater', 'hoodie', 'blouse', 'vest', 'cardigan'],
  Bottoms:    ['trousers', 'jeans', 'skirt', 'shorts', 'leggings', 'chinos'],
  Outerwear:  ['jacket', 'coat', 'blazer'],
  Shoes:      ['shoe', 'boot', 'sneaker', 'sandal', 'loafer'],
  Dresses:    ['dress', 'jumpsuit'],
  Accessories:['hat', 'bag', 'belt', 'glasses', 'glove', 'sock'],
};

const CATEGORY_COLORS: Record<string, string> = {
  Tops:       '#7C5CBF',
  Bottoms:    '#5BA4CF',
  Outerwear:  '#E8A0BF',
  Shoes:      '#4CAF88',
  Dresses:    '#F5A623',
  Accessories:'#9D7FD4',
  Other:      '#606080',
};

const SEASON_LABELS_SHORT: Record<string, string> = {
  summer:       'Sum',
  winter:       'Win',
  spring_autumn:'Spr/Aut',
  all_season:   'All',
};

function categoriseItem(item: WardrobeItem): string {
  const cat = (item.category ?? '').toLowerCase();
  for (const [group, keywords] of Object.entries(CATEGORY_GROUPS)) {
    if (keywords.some((k) => cat.includes(k))) return group;
  }
  return 'Other';
}

function mode<T>(arr: T[]): T | null {
  if (!arr.length) return null;
  const counts = arr.reduce<Record<string, number>>((acc, v) => {
    const k = String(v);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
  return arr.reduce((a, b) => (counts[String(a)] >= counts[String(b)] ? a : b));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, icon }: { label: string; value: string | number; icon: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** Donut ring built from stacked Views — no SVG dep needed */
function DonutChart({ segments }: { segments: { label: string; count: number; color: string }[] }) {
  const total = segments.reduce((s, sg) => s + sg.count, 0);
  if (total === 0) return null;

  // We render a bar chart instead of actual arc donut (pure RN compatible)
  return (
    <View style={styles.donutWrapper}>
      {/* Stacked horizontal bar */}
      <View style={styles.barChart}>
        {segments.filter(s => s.count > 0).map((seg) => {
          const pct = (seg.count / total) * 100;
          return (
            <View
              key={seg.label}
              style={[
                styles.barSegment,
                { flex: seg.count, backgroundColor: seg.color },
              ]}
            />
          );
        })}
      </View>
      {/* Legend */}
      <View style={styles.legendGrid}>
        {segments.filter(s => s.count > 0).map((seg) => {
          const pct = Math.round((seg.count / total) * 100);
          return (
            <View key={seg.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
              <Text style={styles.legendLabel}>{seg.label}</Text>
              <Text style={styles.legendPct}>{pct}%</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ColorPaletteSection({ items }: { items: WardrobeItem[] }) {
  const colorCounts = useMemo(() => {
    const counts: Record<string, { hex: string; name: string; count: number }> = {};
    for (const item of items) {
      const primary = item.colors?.[0];
      if (!primary) continue;
      const key = primary.hex;
      if (!counts[key]) counts[key] = { hex: primary.hex, name: primary.name, count: 0 };
      counts[key].count++;
    }
    return Object.values(counts).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [items]);

  if (colorCounts.length === 0) return null;

  return (
    <Animated.View entering={FadeInDown.delay(300).duration(500)}>
      <Text style={styles.sectionTitle}>Your Color Palette</Text>
      <View style={styles.insightCard}>
        <View style={styles.colorStrip}>
          {colorCounts.map((c) => (
            <View key={c.hex} style={[styles.colorStripSegment, { backgroundColor: c.hex, flex: c.count }]} />
          ))}
        </View>
        <View style={styles.colorSwatches}>
          {colorCounts.map((c) => (
            <View key={c.hex} style={styles.swatchItem}>
              <View style={[styles.swatch, { backgroundColor: c.hex }]} />
              <Text style={styles.swatchLabel} numberOfLines={1}>{c.name}</Text>
            </View>
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

function StyleDNA({ items }: { items: WardrobeItem[] }) {
  const dna = useMemo(() => {
    const patterns = items.map(i => i.pattern).filter(Boolean) as string[];
    const materials = items.map(i => i.material).filter(Boolean) as string[];
    const formalityVals = items.map(i => i.formality).filter(Boolean) as number[];
    const seasons = items.map(i => i.season).filter(Boolean) as string[];

    const topPattern = mode(patterns) ?? 'plain';
    const topMaterial = mode(materials) ?? 'unknown';
    const avgFormality = formalityVals.length
      ? Math.round(formalityVals.reduce((a, b) => a + b, 0) / formalityVals.length)
      : 3;

    const seasonCounts: Record<string, number> = {};
    for (const s of seasons) seasonCounts[s] = (seasonCounts[s] ?? 0) + 1;
    const totalSeasons = seasons.length || 1;

    return { topPattern, topMaterial, avgFormality, seasonCounts, totalSeasons };
  }, [items]);

  const formalityLabel = FORMALITY_LABELS[dna.avgFormality] ?? 'Smart Casual';

  const SEASON_COLORS: Record<string, string> = {
    summer: Colors.warning,
    winter: Colors.info,
    spring_autumn: Colors.success,
    all_season: Colors.primaryLight,
  };

  return (
    <Animated.View entering={FadeInDown.delay(400).duration(500)}>
      <Text style={styles.sectionTitle}>Your Style DNA</Text>
      <View style={styles.insightCard}>
        <View style={styles.dnaGrid}>
          <View style={styles.dnaItem}>
            <Text style={styles.dnaEmoji}>🎨</Text>
            <Text style={styles.dnaLabel}>Signature Pattern</Text>
            <Text style={styles.dnaValue}>{dna.topPattern}</Text>
          </View>
          <View style={[styles.dnaItem, styles.dnaItemBorderLeft]}>
            <Text style={styles.dnaEmoji}>🧵</Text>
            <Text style={styles.dnaLabel}>Go-To Material</Text>
            <Text style={styles.dnaValue}>{dna.topMaterial}</Text>
          </View>
        </View>

        <View style={styles.dnaDivider} />

        <View style={styles.dnaFormality}>
          <Text style={styles.dnaLabel}>Average Formality</Text>
          <View style={styles.formalityRow}>
            <Text style={styles.formalityMin}>Lounge</Text>
            <View style={styles.formalityTrack}>
              {[1, 2, 3, 4, 5].map((lvl) => (
                <View
                  key={lvl}
                  style={[
                    styles.formalitySegment,
                    lvl <= dna.avgFormality && { backgroundColor: Colors.formalityColors[dna.avgFormality - 1] },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.formalityMax}>Formal</Text>
          </View>
          <Text style={styles.formalityLabel}>{formalityLabel}</Text>
        </View>

        <View style={styles.dnaDivider} />

        <View style={styles.dnaSeasons}>
          <Text style={styles.dnaLabel}>Wardrobe by Season</Text>
          <View style={styles.seasonBars}>
            {(['summer', 'winter', 'spring_autumn', 'all_season'] as const).map((s) => {
              const count = dna.seasonCounts[s] ?? 0;
              const pct = dna.totalSeasons > 0 ? (count / dna.totalSeasons) * 100 : 0;
              return (
                <View key={s} style={styles.seasonBarItem}>
                  <View style={styles.seasonBarTrack}>
                    <View
                      style={[
                        styles.seasonBarFill,
                        { height: `${Math.max(pct, 5)}%`, backgroundColor: SEASON_COLORS[s] },
                      ]}
                    />
                  </View>
                  <Text style={styles.seasonBarLabel}>{SEASON_LABELS_SHORT[s]}</Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

function WearInsights({ items }: { items: WardrobeItem[] }) {
  const insights = useMemo(() => {
    if (!items.length) return null;
    const worn = items.filter((i) => i.times_worn > 0);
    const mostWorn = worn.length ? worn.reduce((a, b) => (a.times_worn > b.times_worn ? a : b)) : null;
    const leastWorn = worn.length > 1 ? worn.reduce((a, b) => (a.times_worn < b.times_worn ? a : b)) : null;
    const avgWears = worn.length
      ? (worn.reduce((s, i) => s + i.times_worn, 0) / worn.length).toFixed(1)
      : '0';
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const unwornCount = items.filter(
      (i) => i.times_worn === 0 || (i.last_worn_at && i.last_worn_at < thirtyDaysAgo)
    ).length;
    const priced = items.filter((i) => i.purchase_price && i.times_worn > 0);
    const avgCostPerWear = priced.length
      ? (priced.reduce((s, i) => s + (i.purchase_price! / i.times_worn), 0) / priced.length).toFixed(0)
      : null;
    return { mostWorn, leastWorn, avgWears, unwornCount, avgCostPerWear };
  }, [items]);

  if (!insights || !items.length) return null;

  return (
    <Animated.View entering={FadeInDown.delay(500).duration(500)}>
      <Text style={styles.sectionTitle}>Wear Insights</Text>
      <View style={styles.wearInsightsRow}>
        <View style={[styles.wearStatBox, { flex: 1 }]}>
          <Text style={styles.wearStatNum}>{insights.avgWears}×</Text>
          <Text style={styles.wearStatLabel}>Avg wears per item</Text>
        </View>
        {insights.avgCostPerWear && (
          <View style={[styles.wearStatBox, { flex: 1 }]}>
            <Text style={styles.wearStatNum}>${insights.avgCostPerWear}</Text>
            <Text style={styles.wearStatLabel}>Avg cost/wear</Text>
          </View>
        )}
      </View>

      {insights.mostWorn && (
        <View style={styles.insightCard}>
          <Text style={styles.insightCardTitle}>🏆 Most Worn</Text>
          <View style={styles.itemRow}>
            <Image
              source={{ uri: insights.mostWorn.clean_image_url ?? insights.mostWorn.image_url }}
              style={styles.itemThumb}
              resizeMode="cover"
            />
            <View style={styles.itemRowInfo}>
              <Text style={styles.itemRowCategory}>{insights.mostWorn.category ?? 'Item'}</Text>
              <Text style={styles.itemRowSub}>Worn {insights.mostWorn.times_worn} times</Text>
            </View>
            <View style={styles.wornBadge}>
              <Text style={styles.wornBadgeText}>{insights.mostWorn.times_worn}×</Text>
            </View>
          </View>
        </View>
      )}

      {insights.leastWorn && (
        <View style={[styles.insightCard, { marginTop: Spacing.sm }]}>
          <Text style={styles.insightCardTitle}>😴 Least Worn</Text>
          <View style={styles.itemRow}>
            <Image
              source={{ uri: insights.leastWorn.clean_image_url ?? insights.leastWorn.image_url }}
              style={styles.itemThumb}
              resizeMode="cover"
            />
            <View style={styles.itemRowInfo}>
              <Text style={styles.itemRowCategory}>{insights.leastWorn.category ?? 'Item'}</Text>
              <Text style={styles.itemRowSub}>Only worn {insights.leastWorn.times_worn} time{insights.leastWorn.times_worn !== 1 ? 's' : ''}</Text>
            </View>
            <TouchableOpacity
              style={styles.remindBtn}
              onPress={() => router.push(`/item/${insights.leastWorn!.id}`)}
            >
              <Text style={styles.remindBtnText}>View</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {insights.unwornCount > 0 && (
        <View style={[styles.alertCard, { marginTop: Spacing.sm }]}>
          <Ionicons name="alert-circle-outline" size={18} color={Colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.alertTitle}>
              {insights.unwornCount} item{insights.unwornCount !== 1 ? 's' : ''} not worn in 30+ days
            </Text>
            <Text style={styles.alertSub}>Give your forgotten pieces some love!</Text>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

function SettingRow({
  icon,
  label,
  subtitle,
  children,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle?: string;
  children?: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity style={styles.settingRow} activeOpacity={0.7} onPress={onPress}>
      <View style={styles.settingIconBg}>
        <Ionicons name={icon} size={18} color={Colors.primary} />
      </View>
      <View style={styles.settingInfo}>
        <Text style={styles.settingLabel}>{label}</Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
        {children}
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { user, profile, reset: resetAuth } = useAuthStore();
  const { items, reset: resetWardrobe } = useWardrobeStore();

  const totalWears = items.reduce((sum, i) => sum + i.times_worn, 0);
  const favorites = items.filter((i) => i.is_favorite).length;
  const totalItems = items.length;

  // Wardrobe composition
  const categorySegments = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      const cat = categoriseItem(item);
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    return Object.entries(CATEGORY_COLORS).map(([label, color]) => ({
      label,
      count: counts[label] ?? 0,
      color,
    })).filter(s => s.count > 0);
  }, [items]);

  const [gapAnalysis, setGapAnalysis] = useState<{
    gaps: GapCard[];
    recommendations: string[];
    summary: string;
    score: number;
  } | null>(null);
  const [gapLoading, setGapLoading] = useState(false);
  const [reminderActive, setReminderActive] = useState(false);

  useEffect(() => {
    isDailyReminderScheduled().then(setReminderActive);
  }, []);

  const handleToggleReminder = async () => {
    if (reminderActive) {
      Alert.alert('Daily Outfit Reminder', 'Daily reminder is currently set for 8:00 AM.', [
        { text: 'Keep Enabled', style: 'cancel' },
        {
          text: 'Turn Off',
          style: 'destructive',
          onPress: async () => {
            await cancelDailyOutfitReminder();
            setReminderActive(false);
            Alert.alert('Disabled', 'Daily outfit reminder has been turned off.');
          },
        },
      ]);
    } else {
      const success = await scheduleDailyOutfitReminder(8, 0);
      if (success) {
        setReminderActive(true);
        Alert.alert('Reminder Set! ⏰', 'You will receive daily outfit inspiration every morning at 8:00 AM.');
      } else {
        Alert.alert('Permission Needed', 'Please allow notifications to receive your daily outfit suggestions.');
      }
    }
  };

  const loadGapAnalysis = useCallback(async () => {
    if (!user?.id || items.length === 0) return;
    setGapLoading(true);
    const result = await getWardrobeAnalysis(user.id);
    if (result.success && result.gaps) {
      setGapAnalysis({
        gaps: result.gaps,
        recommendations: result.recommendations ?? [],
        summary: result.summary ?? '',
        score: result.score ?? 0,
      });
    }
    setGapLoading(false);
  }, [user?.id, items.length]);

  useEffect(() => { loadGapAnalysis(); }, [loadGapAnalysis]);

  const handleSignOut = async () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          resetWardrobe();
          resetAuth();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* ── Header ── */}
        <Animated.View entering={FadeInDown.duration(400)}>
          <LinearGradient colors={Gradients.dark} style={styles.headerGradient}>
            {/* Avatar */}
            <View style={styles.avatarWrapper}>
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
              ) : (
                <LinearGradient colors={Gradients.hero} style={styles.avatarPlaceholder}>
                  <Text style={styles.avatarInitial}>
                    {(profile?.display_name ?? user?.email ?? 'U')[0].toUpperCase()}
                  </Text>
                </LinearGradient>
              )}
              {/* Glow ring */}
              <View style={styles.avatarGlow} />
            </View>
            <Text style={styles.displayName}>{profile?.display_name ?? 'Fashionista'}</Text>
            <Text style={styles.email}>{user?.email}</Text>

            {profile?.style_preferences && profile.style_preferences.length > 0 && (
              <View style={styles.styleTags}>
                {profile.style_preferences.map((style: string) => (
                  <View key={style} style={styles.styleTag}>
                    <Text style={styles.styleTagText}>{style}</Text>
                  </View>
                ))}
              </View>
            )}
          </LinearGradient>
        </Animated.View>

        {/* ── Quick Stats ── */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)} style={styles.statsRow}>
          <StatCard label="Items" value={totalItems} icon="👗" />
          <StatCard label="Favorites" value={favorites} icon="❤️" />
          <StatCard label="Total Wears" value={totalWears} icon="✨" />
        </Animated.View>

        {/* ── Wardrobe Composition ── */}
        {categorySegments.length > 0 && (
          <Animated.View entering={FadeInDown.delay(200).duration(500)}>
            <Text style={styles.sectionTitle}>Wardrobe Composition</Text>
            <View style={styles.insightCard}>
              <DonutChart segments={categorySegments} />
            </View>
          </Animated.View>
        )}

        {/* ── Color Palette ── */}
        {items.length > 0 && <ColorPaletteSection items={items} />}

        {/* ── Style DNA ── */}
        {items.length > 0 && <StyleDNA items={items} />}

        {/* ── Wear Insights ── */}
        {items.length > 0 && <WearInsights items={items} />}

        {/* ── Preferences ── */}
        <Animated.View entering={FadeInDown.delay(600).duration(400)}>
          <Text style={styles.sectionLabel}>Preferences</Text>
          <View style={styles.settingsCard}>
            <SettingRow icon="location-outline" label="Location" subtitle={profile?.city ?? 'Not set'} />
            <View style={styles.divider} />
            <SettingRow
              icon="notifications-outline"
              label="Daily outfit reminder"
              subtitle={reminderActive ? 'Active · Every day at 8:00 AM' : 'Tap to enable (8:00 AM)'}
              onPress={handleToggleReminder}
            />
            <View style={styles.divider} />
            <SettingRow
              icon="color-palette-outline"
              label="Style preferences"
              subtitle={(profile?.style_preferences ?? []).join(', ') || 'Set your style'}
              onPress={() => router.push('/preferences')}
            />
          </View>

          <Text style={styles.sectionLabel}>App</Text>
          <View style={styles.settingsCard}>
            <SettingRow icon="information-circle-outline" label="About SmartDrobe" subtitle="v1.0.0" />
            <View style={styles.divider} />
            <SettingRow icon="shield-checkmark-outline" label="Privacy Policy" />
            <View style={styles.divider} />
            <SettingRow icon="document-text-outline" label="Dataset Attribution">
              <Text style={styles.attributionText}>
                Fashionpedia CC BY 4.0 · Open Images V7 CC BY 4.0
              </Text>
            </SettingRow>
          </View>

          {/* ── Wardrobe Gaps ── */}
          {items.length > 0 && (
            <Animated.View entering={FadeInDown.delay(650).duration(400)}>
              <View style={styles.gapHeader}>
                <Text style={styles.sectionLabel}>Wardrobe Gaps</Text>
                <TouchableOpacity onPress={loadGapAnalysis} disabled={gapLoading} style={styles.refreshBtn}>
                  {gapLoading ? (
                    <ActivityIndicator size="small" color={Colors.primary} />
                  ) : (
                    <Ionicons name="refresh-outline" size={16} color={Colors.primary} />
                  )}
                </TouchableOpacity>
              </View>
              {gapAnalysis && (
                <View>
                  {/* Completeness score */}
                  <View style={styles.gapScoreCard}>
                    <Text style={styles.gapScoreLabel}>Wardrobe Completeness</Text>
                    <View style={styles.gapScoreRow}>
                      <View style={styles.gapScoreBarBg}>
                        <View style={[styles.gapScoreBar, {
                          width: `${gapAnalysis.score}%` as any,
                          backgroundColor: gapAnalysis.score >= 70 ? Colors.success : gapAnalysis.score >= 40 ? Colors.warning : Colors.error,
                        }]} />
                      </View>
                      <Text style={styles.gapScoreNum}>{gapAnalysis.score}%</Text>
                    </View>
                    <Text style={styles.gapSummary}>{gapAnalysis.summary}</Text>
                  </View>

                  {/* Gap cards */}
                  {gapAnalysis.gaps.slice(0, 4).map((gap, i) => (
                    <View key={i} style={[
                      styles.gapCard,
                      { borderLeftColor: gap.severity === 'high' ? Colors.error : gap.severity === 'medium' ? Colors.warning : Colors.info }
                    ]}>
                      <Text style={styles.gapCardIcon}>{gap.icon}</Text>
                      <View style={styles.gapCardText}>
                        <Text style={styles.gapCardTitle}>{gap.title}</Text>
                        <Text style={styles.gapCardDesc}>{gap.description}</Text>
                      </View>
                    </View>
                  ))}

                  {/* Recommendations */}
                  {gapAnalysis.recommendations.length > 0 && (
                    <View style={styles.recsCard}>
                      <Text style={styles.recsTitle}>🛍️ Shopping Suggestions</Text>
                      {gapAnalysis.recommendations.slice(0, 5).map((rec, i) => (
                        <View key={i} style={styles.recRow}>
                          <View style={styles.recDot} />
                          <Text style={styles.recText}>{rec}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}
              {gapLoading && !gapAnalysis && (
                <View style={styles.gapLoader}>
                  <ActivityIndicator color={Colors.primary} />
                  <Text style={styles.gapLoaderText}>Analysing your wardrobe…</Text>
                </View>
              )}
            </Animated.View>
          )}

          {/* Sign Out */}
          <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut} activeOpacity={0.8}>
            <Ionicons name="log-out-outline" size={18} color={Colors.error} />
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </Animated.View>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  scroll: { paddingBottom: 100 },

  // Header
  headerGradient: {
    alignItems: 'center',
    paddingVertical: Spacing['2xl'],
    paddingHorizontal: Spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  avatarWrapper: {
    marginBottom: Spacing.lg,
    position: 'relative',
  },
  avatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3,
    borderColor: Colors.primary,
  },
  avatarPlaceholder: {
    width: 90,
    height: 90,
    borderRadius: 45,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarGlow: {
    position: 'absolute',
    inset: -6,
    borderRadius: 51,
    borderWidth: 1.5,
    borderColor: `${Colors.primary}40`,
  },
  avatarInitial: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['3xl'],
    color: '#fff',
  },
  displayName: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  email: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  styleTags: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
  styleTag: {
    backgroundColor: `${Colors.primary}20`,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: `${Colors.primary}40`,
  },
  styleTagText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.primaryLight,
    textTransform: 'capitalize',
  },

  // Quick stats
  statsRow: {
    flexDirection: 'row',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statIcon: { fontSize: 22, marginBottom: Spacing.xs },
  statValue: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
  },
  statLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },

  // Section titles
  sectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    marginTop: Spacing.xs,
  },
  sectionLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    marginTop: Spacing.lg,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  // Generic insight card
  insightCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  insightCardTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    padding: Spacing.lg,
    paddingBottom: Spacing.sm,
  },

  // Donut (composition bar chart)
  donutWrapper: { padding: Spacing.lg },
  barChart: {
    flexDirection: 'row',
    height: 16,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
    marginBottom: Spacing.lg,
  },
  barSegment: { height: '100%' },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: '45%',
  },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    flex: 1,
  },
  legendPct: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.xs,
    color: Colors.textPrimary,
  },

  // Color palette
  colorStrip: {
    flexDirection: 'row',
    height: 40,
  },
  colorStripSegment: { height: '100%' },
  colorSwatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  swatchItem: { alignItems: 'center', gap: 4 },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: Colors.border,
  },
  swatchLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    textTransform: 'capitalize',
    maxWidth: 40,
    textAlign: 'center',
  },

  // Style DNA
  dnaGrid: { flexDirection: 'row' },
  dnaItem: {
    flex: 1,
    padding: Spacing.lg,
    gap: 3,
  },
  dnaItemBorderLeft: {
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
  dnaEmoji: { fontSize: 22, marginBottom: 4 },
  dnaLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dnaValue: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
    marginTop: 1,
  },
  dnaDivider: { height: 1, backgroundColor: Colors.border },
  dnaFormality: { padding: Spacing.lg, gap: Spacing.sm },
  formalityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  formalityMin: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 10,
    color: Colors.textMuted,
  },
  formalityTrack: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
    height: 8,
  },
  formalitySegment: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.bgElevated,
  },
  formalityMax: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 10,
    color: Colors.textMuted,
  },
  formalityLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primaryLight,
  },
  dnaSeasons: { padding: Spacing.lg, gap: Spacing.md },
  seasonBars: {
    flexDirection: 'row',
    height: 64,
    gap: Spacing.md,
    alignItems: 'flex-end',
  },
  seasonBarItem: { flex: 1, alignItems: 'center', gap: 4 },
  seasonBarTrack: {
    flex: 1,
    width: '80%',
    backgroundColor: Colors.bgElevated,
    borderRadius: 4,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  seasonBarFill: {
    width: '100%',
    borderRadius: 4,
    minHeight: 4,
  },
  seasonBarLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    textAlign: 'center',
  },

  // Wear insights
  wearInsightsRow: {
    flexDirection: 'row',
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  wearStatBox: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  wearStatNum: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
  },
  wearStatLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 2,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    paddingTop: 0,
  },
  itemThumb: {
    width: 52,
    height: 64,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.bgElevated,
  },
  itemRowInfo: { flex: 1 },
  itemRowCategory: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
  },
  itemRowSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  wornBadge: {
    backgroundColor: `${Colors.primary}20`,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: `${Colors.primary}40`,
  },
  wornBadgeText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primaryLight,
  },
  remindBtn: {
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
  },
  remindBtnText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },

  // Alert card
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: `${Colors.warning}12`,
    borderRadius: BorderRadius.lg,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: `${Colors.warning}30`,
  },
  alertTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.warning,
  },
  alertSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: `${Colors.warning}AA`,
    marginTop: 2,
  },

  // Settings
  settingsCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  settingIconBg: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.sm,
    backgroundColor: `${Colors.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingInfo: { flex: 1 },
  settingLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  settingSubtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginLeft: 52 + Spacing.lg + Spacing.md,
  },
  attributionText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },

  // Sign out
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.md,
    marginBottom: Spacing.xl,
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: `${Colors.error}40`,
    backgroundColor: `${Colors.error}10`,
  },
  signOutText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.error,
  },

  // Wardrobe Gaps
  gapHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: `${Colors.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gapScoreCard: {
    marginHorizontal: Spacing.xl,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  gapScoreLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
  },
  gapScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  gapScoreBarBg: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.bgElevated,
    overflow: 'hidden',
  },
  gapScoreBar: {
    height: '100%',
    borderRadius: 4,
  },
  gapScoreNum: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    minWidth: 40,
    textAlign: 'right',
  },
  gapSummary: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginTop: Spacing.sm,
  },
  gapCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderLeftWidth: 4,
    padding: Spacing.md,
  },
  gapCardIcon: { fontSize: 22, marginTop: 1 },
  gapCardText: { flex: 1 },
  gapCardTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    marginBottom: 2,
  },
  gapCardDesc: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  recsCard: {
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  recsTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  recDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.primary,
    marginTop: 5,
  },
  recText: {
    flex: 1,
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  gapLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
  },
  gapLoaderText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
  },
});

