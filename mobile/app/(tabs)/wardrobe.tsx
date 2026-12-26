import React, { useEffect, useCallback, useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
  RefreshControl,
  Alert,
  Modal,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import Animated, {
  FadeIn, FadeInDown, Layout,
  useAnimatedStyle, useSharedValue, withSequence, withSpring,
} from 'react-native-reanimated';
import { useAuthStore } from '../../stores/authStore';
import { useWardrobeStore } from '../../stores/wardrobeStore';
import { uploadWardrobeImage, createWardrobeItem, updateWardrobeItem } from '../../lib/supabase';
import { analyzeGarment } from '../../lib/api';
import {
  Colors, Typography, Spacing, BorderRadius, Shadows, Gradients,
} from '../../lib/constants';
import type { WardrobeItem, FilterCategory, SortOption } from '../../types';
import { WardrobeGridSkeleton } from '../../components/WardrobeGridSkeleton';

const FILTER_TABS: FilterCategory[] = ['All', 'Tops', 'Bottoms', 'Outerwear', 'Dresses', 'Shoes', 'Accessories'];

const SORT_OPTIONS: { id: SortOption; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'recent',     label: 'Recent',     icon: 'time-outline' },
  { id: 'most_worn',  label: 'Most Worn',  icon: 'star-outline' },
  { id: 'formality',  label: 'Formality',  icon: 'sparkles-outline' },
  { id: 'color',      label: 'Color',      icon: 'color-palette-outline' },
  { id: 'season',     label: 'Season',     icon: 'sunny-outline' },
];

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

function ItemCard({ item, index, onPress }: { item: WardrobeItem; index: number; onPress: () => void }) {
  const primaryColor = item.colors?.[0];
  return (
    <AnimatedTouchable
      entering={FadeIn.delay(index * 50).duration(300)}
      layout={Layout.springify()}
      style={styles.itemCard}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Image
        source={{ uri: item.clean_image_url ?? item.image_url }}
        style={styles.itemImage}
        resizeMode="cover"
      />
      {item.is_favorite && (
        <View style={styles.favoriteTag}>
          <Ionicons name="heart" size={12} color={Colors.accent} />
        </View>
      )}
      {item.times_worn > 0 && (
        <View style={styles.wornBadge}>
          <Text style={styles.wornText}>{item.times_worn}x</Text>
        </View>
      )}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.75)']}
        style={styles.itemGradient}
      />
      <View style={styles.itemMeta}>
        {primaryColor && (
          <View style={[styles.colorDot, { backgroundColor: primaryColor.hex }]} />
        )}
        <Text style={styles.itemCategory} numberOfLines={1}>
          {item.category ?? 'Item'}
        </Text>
        {item.formality !== undefined && (
          <View style={[styles.formalityDot, { backgroundColor: Colors.formalityColors[(item.formality ?? 1) - 1] }]} />
        )}
      </View>
    </AnimatedTouchable>
  );
}

export default function WardrobeScreen() {
  const { user } = useAuthStore();
  const { filteredItems, isLoading, fetchItems, setFilter, setSort, activeFilter, activeSort, addItem } = useWardrobeStore();
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSortModal, setShowSortModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchVisible, setSearchVisible] = useState(false);

  // FAB press scale animation
  const fabScale = useSharedValue(1);
  const fabAnimStyle = useAnimatedStyle(() => ({ transform: [{ scale: fabScale.value }] }));
  const onFabPress = () => {
    fabScale.value = withSequence(withSpring(0.88), withSpring(1));
    setShowAddModal(true);
  };

  useEffect(() => {
    if (user) fetchItems(user.id);
  }, [user]);

  const onRefresh = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    await fetchItems(user.id);
    setRefreshing(false);
  }, [user]);

  // Local search filter
  const displayItems = useMemo(() => {
    if (!searchQuery.trim()) return filteredItems;
    const q = searchQuery.toLowerCase();
    return filteredItems.filter((item) =>
      (item.category ?? '').toLowerCase().includes(q) ||
      (item.subcategory ?? '').toLowerCase().includes(q) ||
      (item.pattern ?? '').toLowerCase().includes(q) ||
      (item.material ?? '').toLowerCase().includes(q) ||
      item.colors?.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [filteredItems, searchQuery]);

  const pickAndUploadImage = async (fromCamera: boolean) => {
    setShowAddModal(false);
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });

    if (result.canceled || !result.assets?.[0]) return;
    const imageUri = result.assets[0].uri;

    setUploading(true);
    try {
      const fileName = `${Date.now()}.jpg`;
      const imageUrl = await uploadWardrobeImage(user!.id, imageUri, fileName);

      const analysis = await analyzeGarment(imageUri);

      // Upload background-removed image if available
      let cleanImageUrl: string | undefined;
      if (analysis.analysis?.clean_image_base64) {
        try {
          const cleanFileName = `clean_${Date.now()}.png`;
          const cleanPath = `${user!.id}/${cleanFileName}`;
          const cleanBytes = Uint8Array.from(atob(analysis.analysis.clean_image_base64), c => c.charCodeAt(0));

          const { error: cleanUploadError } = await (await import('../../lib/supabase')).supabase.storage
            .from('wardrobe-images')
            .upload(cleanPath, cleanBytes.buffer, {
              contentType: 'image/png',
              upsert: false,
            });

          if (!cleanUploadError) {
            const { data: cleanUrlData } = (await import('../../lib/supabase')).supabase.storage
              .from('wardrobe-images')
              .getPublicUrl(cleanPath);
            cleanImageUrl = cleanUrlData.publicUrl;
          }
        } catch (cleanErr) {
          console.warn('Clean image upload failed, continuing without it:', cleanErr);
        }
      }

      const { data, error } = await createWardrobeItem({
        user_id: user!.id,
        image_url: imageUrl,
        clean_image_url: cleanImageUrl,
        category: analysis.analysis?.category,
        subcategory: analysis.analysis?.subcategory,
        colors: analysis.analysis?.colors ?? [],
        pattern: analysis.analysis?.pattern,
        material: analysis.analysis?.material,
        formality: analysis.analysis?.formality,
        season: analysis.analysis?.season,
        ai_confidence: analysis.analysis?.confidence,
      });

      if (error) throw new Error(error.message);
      if (data) addItem(data as WardrobeItem);

      Alert.alert(
        'Item Added!',
        `${analysis.analysis?.category ?? 'Item'} detected with ${Math.round((analysis.analysis?.confidence ?? 0) * 100)}% confidence`,
      );
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to add item');
    } finally {
      setUploading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <Animated.View entering={FadeInDown.duration(400)} style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>My Wardrobe</Text>
          <Text style={styles.headerSubtitle}>
            {displayItems.length} item{displayItems.length !== 1 ? 's' : ''}
            {searchQuery ? ` matching "${searchQuery}"` : ''}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => setSearchVisible(!searchVisible)}
          >
            <Ionicons name={searchVisible ? 'close' : 'search-outline'} size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn} onPress={() => setShowSortModal(true)}>
            <Ionicons name="swap-vertical-outline" size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Search bar */}
      {searchVisible && (
        <Animated.View entering={FadeInDown.duration(250)} style={styles.searchWrapper}>
          <Ionicons name="search" size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by color, category, material..."
            placeholderTextColor={Colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </Animated.View>
      )}

      {/* Filter tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterContent}
      >
        {FILTER_TABS.map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.filterTab, activeFilter === tab && styles.filterTabActive]}
            onPress={() => setFilter(tab)}
            activeOpacity={0.75}
          >
            {activeFilter === tab && (
              <LinearGradient colors={Gradients.primary} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
            )}
            <Text style={[styles.filterLabel, activeFilter === tab && styles.filterLabelActive]}>
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Grid */}
      {isLoading && !refreshing ? (
        <WardrobeGridSkeleton count={6} />
      ) : displayItems.length === 0 ? (
        <View style={styles.emptyContainer}>
          <LinearGradient colors={Gradients.primary} style={styles.emptyIcon}>
            <Ionicons name="shirt-outline" size={40} color="#fff" />
          </LinearGradient>
          <Text style={styles.emptyTitle}>
            {searchQuery ? 'No matching items' : 'Your wardrobe is empty'}
          </Text>
          <Text style={styles.emptySubtitle}>
            {searchQuery ? 'Try a different search term' : 'Tap the + button to add your first item'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={displayItems}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.gridContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
          }
          renderItem={({ item, index }) => (
            <ItemCard
              item={item}
              index={index}
              onPress={() => router.push(`/item/${item.id}`)}
            />
          )}
        />
      )}

      {/* Uploading overlay */}
      {uploading && (
        <View style={styles.uploadingOverlay}>
          <Animated.View entering={FadeIn.duration(300)} style={styles.uploadingCard}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.uploadingText}>Analyzing with AI...</Text>
            <Text style={styles.uploadingSubtext}>Detecting category, colors & style</Text>
          </Animated.View>
        </View>
      )}

      {/* FAB */}
      <Animated.View style={[styles.fab, fabAnimStyle]}>
        <TouchableOpacity onPress={onFabPress} activeOpacity={0.85}>
          <LinearGradient colors={Gradients.primary} style={styles.fabGradient}>
            <Ionicons name="add" size={28} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>
      </Animated.View>

      {/* Add Item Modal */}
      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowAddModal(false)}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Add Clothing Item</Text>
            <TouchableOpacity style={styles.sheetOption} onPress={() => pickAndUploadImage(true)}>
              <View style={[styles.sheetIconBg, { backgroundColor: `${Colors.primary}20` }]}>
                <Ionicons name="camera-outline" size={22} color={Colors.primary} />
              </View>
              <View>
                <Text style={styles.sheetOptionTitle}>Take Photo</Text>
                <Text style={styles.sheetOptionSub}>Use your camera to capture</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetOption} onPress={() => pickAndUploadImage(false)}>
              <View style={[styles.sheetIconBg, { backgroundColor: `${Colors.accent}20` }]}>
                <Ionicons name="images-outline" size={22} color={Colors.accent} />
              </View>
              <View>
                <Text style={styles.sheetOptionTitle}>Choose from Library</Text>
                <Text style={styles.sheetOptionSub}>Pick from your photo gallery</Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Sort Modal */}
      <Modal visible={showSortModal} transparent animationType="slide" onRequestClose={() => setShowSortModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSortModal(false)}>
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Sort By</Text>
            {SORT_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.id}
                style={[styles.sortOption, activeSort === opt.id && styles.sortOptionActive]}
                onPress={() => { setSort(opt.id); setShowSortModal(false); }}
              >
                <Ionicons name={opt.icon} size={20} color={activeSort === opt.id ? Colors.primary : Colors.textSecondary} />
                <Text style={[styles.sortLabel, activeSort === opt.id && styles.sortLabelActive]}>
                  {opt.label}
                </Text>
                {activeSort === opt.id && (
                  <Ionicons name="checkmark" size={18} color={Colors.primary} style={{ marginLeft: 'auto' }} />
                )}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const CARD_WIDTH = '48%';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
  },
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
  headerActions: { flexDirection: 'row', gap: Spacing.sm },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgCard,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  // Search
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  filterScroll: { maxHeight: 44 },
  filterContent: { paddingHorizontal: Spacing.xl, gap: Spacing.sm },
  filterTab: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  filterTabActive: { borderColor: Colors.primary },
  filterLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  filterLabelActive: { color: '#fff' },
  gridContent: { padding: Spacing.lg, gap: Spacing.md },
  row: { justifyContent: 'space-between' },
  itemCard: {
    width: CARD_WIDTH,
    aspectRatio: 0.75,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    backgroundColor: Colors.bgCard,
    ...Shadows.md,
  },
  itemImage: { width: '100%', height: '100%' },
  favoriteTag: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: BorderRadius.full,
    padding: 4,
  },
  wornBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: BorderRadius.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  wornText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: 9,
    color: '#fff',
  },
  itemGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  itemMeta: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  itemCategory: {
    flex: 1,
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.xs,
    color: Colors.textPrimary,
    textTransform: 'capitalize',
  },
  formalityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.md },
  loadingText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.lg },
  emptyIcon: {
    width: 90,
    height: 90,
    borderRadius: BorderRadius.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
  },
  emptySubtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    borderRadius: 30,
    overflow: 'hidden',
    ...Shadows.lg,
  },
  fabGradient: {
    width: 58,
    height: 58,
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadingCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.xl,
    padding: Spacing['2xl'],
    alignItems: 'center',
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    minWidth: 250,
  },
  uploadingText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.md,
    color: Colors.textPrimary,
  },
  uploadingSubtext: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    backgroundColor: Colors.bgSheet,
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    padding: Spacing.xl,
    paddingBottom: Spacing['3xl'],
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: Spacing.xl,
  },
  sheetTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
    marginBottom: Spacing.xl,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  sheetIconBg: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetOptionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  sheetOptionSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  // Sort modal
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.xs,
  },
  sortOptionActive: {
    backgroundColor: `${Colors.primary}15`,
  },
  sortLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
  },
  sortLabelActive: { color: Colors.primaryLight },
});
