/**
 * Outfit History Screen (Phase 3 — Feature 3)
 *
 * Shows a calendar strip with wear-logged days highlighted,
 * daily outfit cards, and a streak tracker.
 */
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useAuthStore } from '../stores/authStore';
import { getWearHistory, getWornDatesForMonth } from '../lib/supabase';
import { Colors, Typography, Spacing, BorderRadius, Gradients, Shadows } from '../lib/constants';

const DAYS_OF_WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

type WearEntry = {
  id: string;
  worn_date: string;
  occasion?: string;
  notes?: string;
  outfits?: {
    id: string;
    name?: string;
    occasion?: string;
    compatibility_score: number;
    overall_score: number;
    outfit_items?: {
      position: string;
      wardrobe_items?: { id: string; image_url: string; clean_image_url?: string; category: string };
    }[];
  } | null;
};

function toLocalDateStr(date: Date): string {
  return date.toISOString().split('T')[0];
}

// ─── Calendar Strip ───────────────────────────────────────────────────────────

function CalendarStrip({
  year,
  month,
  wornDates,
  selectedDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
}: {
  year: number;
  month: number;
  wornDates: string[];
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}) {
  const today = toLocalDateStr(new Date());
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const wornSet = new Set(wornDates);

  const cells: (number | null)[] = [
    ...Array(firstDayOfWeek).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <View style={calStyles.container}>
      {/* Month navigation */}
      <View style={calStyles.nav}>
        <TouchableOpacity onPress={onPrevMonth} style={calStyles.navBtn}>
          <Ionicons name="chevron-back" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={calStyles.monthLabel}>
          {MONTH_NAMES[month - 1]} {year}
        </Text>
        <TouchableOpacity onPress={onNextMonth} style={calStyles.navBtn}>
          <Ionicons name="chevron-forward" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Day-of-week headers */}
      <View style={calStyles.weekRow}>
        {DAYS_OF_WEEK.map((d) => (
          <Text key={d} style={calStyles.weekDay}>{d}</Text>
        ))}
      </View>

      {/* Date grid */}
      <View style={calStyles.grid}>
        {cells.map((day, idx) => {
          if (!day) return <View key={`empty-${idx}`} style={calStyles.cell} />;
          const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isToday = dateStr === today;
          const isWorn = wornSet.has(dateStr);
          const isSelected = dateStr === selectedDate;
          const isFuture = dateStr > today;

          return (
            <TouchableOpacity
              key={dateStr}
              style={[
                calStyles.cell,
                isSelected && calStyles.cellSelected,
                isToday && !isSelected && calStyles.cellToday,
              ]}
              onPress={() => !isFuture && onSelectDate(dateStr)}
              activeOpacity={isFuture ? 1 : 0.7}
              disabled={isFuture}
            >
              {isSelected ? (
                <LinearGradient colors={Gradients.primary} style={calStyles.cellGradient}>
                  <Text style={[calStyles.cellText, calStyles.cellTextSelected]}>{day}</Text>
                </LinearGradient>
              ) : (
                <Text style={[
                  calStyles.cellText,
                  isToday && calStyles.cellTextToday,
                  isFuture && calStyles.cellTextFuture,
                ]}>{day}</Text>
              )}
              {isWorn && !isSelected && (
                <View style={calStyles.wornDot} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const calStyles = StyleSheet.create({
  container: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
    overflow: 'hidden',
  },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  weekRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  cellSelected: { borderRadius: BorderRadius.full, overflow: 'hidden' },
  cellGradient: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cellToday: {
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderRadius: 17,
    width: 34,
    height: 34,
  },
  cellText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  cellTextSelected: { color: '#fff', fontFamily: Typography.fontFamily.bold },
  cellTextToday: { color: Colors.primary },
  cellTextFuture: { color: Colors.textMuted, opacity: 0.4 },
  wornDot: {
    position: 'absolute',
    bottom: 3,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.success,
  },
});

// ─── Outfit Entry Card ────────────────────────────────────────────────────────

function WearCard({ entry }: { entry: WearEntry }) {
  const outfit = entry.outfits;
  const items = outfit?.outfit_items ?? [];
  const scorePercent = outfit ? Math.round((outfit.overall_score ?? 0) * 100) : null;

  return (
    <Animated.View entering={FadeInDown.duration(300)} style={cardStyles.container}>
      <View style={cardStyles.header}>
        <View>
          <Text style={cardStyles.outfitName}>
            {outfit?.name ?? 'Unnamed Outfit'}
          </Text>
          {entry.occasion && (
            <Text style={cardStyles.occasion}>{entry.occasion}</Text>
          )}
        </View>
        {scorePercent !== null && (
          <View style={cardStyles.scoreBadge}>
            <Text style={cardStyles.scoreText}>{scorePercent}%</Text>
          </View>
        )}
      </View>

      {items.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={cardStyles.itemsRow}>
          {items.map((oi, i) => {
            const wi = oi.wardrobe_items;
            if (!wi) return null;
            return (
              <View key={wi.id + i} style={cardStyles.itemThumbWrapper}>
                <Image
                  source={{ uri: wi.clean_image_url ?? wi.image_url }}
                  style={cardStyles.itemThumb}
                  resizeMode="cover"
                />
                <Text style={cardStyles.itemPos}>{oi.position}</Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      {entry.notes ? (
        <Text style={cardStyles.notes}>"{entry.notes}"</Text>
      ) : null}
    </Animated.View>
  );
}

const cardStyles = StyleSheet.create({
  container: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    overflow: 'hidden',
    ...Shadows.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  outfitName: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  occasion: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  scoreBadge: {
    backgroundColor: `${Colors.success}20`,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
  },
  scoreText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xs,
    color: Colors.success,
  },
  itemsRow: { paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  itemThumbWrapper: { marginRight: Spacing.sm, alignItems: 'center' },
  itemThumb: {
    width: 72,
    height: 90,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.bgElevated,
  },
  itemPos: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    textTransform: 'capitalize',
    marginTop: 3,
  },
  notes: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
});

// ─── Main Screen ───────────────────────────────────────────────────────────────

export default function HistoryScreen() {
  const { user } = useAuthStore();
  const today = new Date();
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState<string | null>(toLocalDateStr(today));
  const [wornDates, setWornDates] = useState<string[]>([]);
  const [entries, setEntries] = useState<WearEntry[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [monthLogCount, setMonthLogCount] = useState(0);

  const loadCalendar = useCallback(async () => {
    if (!user?.id) return;
    setCalendarLoading(true);
    const { data } = await getWornDatesForMonth(user.id, currentYear, currentMonth);
    setWornDates(data ?? []);
    setMonthLogCount((data ?? []).length);
    setCalendarLoading(false);
  }, [user?.id, currentYear, currentMonth]);

  const loadEntriesForDate = useCallback(async (date: string) => {
    if (!user?.id) return;
    setEntriesLoading(true);
    const { data } = await getWearHistory(user.id, date, date);
    setEntries((data as WearEntry[]) ?? []);
    setEntriesLoading(false);
  }, [user?.id]);

  useEffect(() => { loadCalendar(); }, [loadCalendar]);

  useEffect(() => {
    if (selectedDate) loadEntriesForDate(selectedDate);
  }, [selectedDate, loadEntriesForDate]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadCalendar();
    if (selectedDate) await loadEntriesForDate(selectedDate);
    setRefreshing(false);
  }, [loadCalendar, loadEntriesForDate, selectedDate]);

  const prevMonth = () => {
    if (currentMonth === 1) { setCurrentMonth(12); setCurrentYear((y) => y - 1); }
    else setCurrentMonth((m) => m - 1);
  };

  const nextMonth = () => {
    const now = new Date();
    if (currentYear > now.getFullYear() || (currentYear === now.getFullYear() && currentMonth >= now.getMonth() + 1)) return;
    if (currentMonth === 12) { setCurrentMonth(1); setCurrentYear((y) => y + 1); }
    else setCurrentMonth((m) => m + 1);
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <Animated.View entering={FadeIn.duration(300)} style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Wear History</Text>
          <Text style={styles.headerSub}>Your outfit calendar</Text>
        </View>
      </Animated.View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* Stats banner */}
        <Animated.View entering={FadeInDown.delay(50).duration(400)} style={styles.statsBanner}>
          <View style={styles.statItem}>
            <Text style={styles.statNum}>{monthLogCount}</Text>
            <Text style={styles.statLabel}>outfits this month</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNum}>{wornDates.length > 0 ? '🔥' : '—'}</Text>
            <Text style={styles.statLabel}>keep your streak!</Text>
          </View>
        </Animated.View>

        {/* Calendar */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          {calendarLoading ? (
            <View style={styles.calLoader}>
              <ActivityIndicator color={Colors.primary} />
            </View>
          ) : (
            <CalendarStrip
              year={currentYear}
              month={currentMonth}
              wornDates={wornDates}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onPrevMonth={prevMonth}
              onNextMonth={nextMonth}
            />
          )}
        </Animated.View>

        {/* Selected date entries */}
        {selectedDate && (
          <View>
            <Text style={styles.dateLabel}>{formatDate(selectedDate)}</Text>
            {entriesLoading ? (
              <View style={styles.entriesLoader}>
                <ActivityIndicator color={Colors.primary} size="small" />
              </View>
            ) : entries.length > 0 ? (
              entries.map((entry) => <WearCard key={entry.id} entry={entry} />)
            ) : (
              <Animated.View entering={FadeIn.duration(300)} style={styles.emptyDay}>
                <Text style={styles.emptyDayEmoji}>👔</Text>
                <Text style={styles.emptyDayText}>No outfit logged for this day</Text>
                <Text style={styles.emptyDayHint}>
                  Tap "Wear Today" on any outfit suggestion to log it here
                </Text>
              </Animated.View>
            )}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },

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

  statsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.xl,
    marginBottom: Spacing.lg,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statNum: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['2xl'],
    color: Colors.textPrimary,
  },
  statLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginTop: 2,
  },
  statDivider: { width: 1, height: 40, backgroundColor: Colors.border },

  calLoader: { height: 280, justifyContent: 'center', alignItems: 'center' },

  dateLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
  },

  entriesLoader: { height: 80, justifyContent: 'center', alignItems: 'center' },

  emptyDay: {
    alignItems: 'center',
    padding: Spacing['2xl'],
    marginHorizontal: Spacing.xl,
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyDayEmoji: { fontSize: 36, marginBottom: Spacing.md },
  emptyDayText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  emptyDayHint: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    textAlign: 'center',
  },
});
