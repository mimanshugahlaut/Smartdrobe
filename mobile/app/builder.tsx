import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  TextInput,
  Modal,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn, Layout } from 'react-native-reanimated';
import { useWardrobeStore } from '../stores/wardrobeStore';
import { useOutfitStore } from '../stores/outfitStore';
import { useAuthStore } from '../stores/authStore';
import { scoreOutfit } from '../lib/api';
import { Colors, Typography, Spacing, BorderRadius, Gradients, Shadows } from '../lib/constants';
import type { WardrobeItem } from '../types';

export default function BuilderScreen() {
  const { items } = useWardrobeStore();
  const { saveOutfit } = useOutfitStore();
  const { user } = useAuthStore();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isScoring, setIsScoring] = useState(false);
  const [scoreResult, setScoreResult] = useState<{
    compatibility_score: number;
    breakdown?: Record<string, number>;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedOutfitId, setSavedOutfitId] = useState<string | null>(null);
  // Save name modal
  const [saveModal, setSaveModal] = useState(false);
  const [outfitName, setOutfitName] = useState('');

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((itemId) => itemId !== id);
      }
      if (prev.length >= 5) {
        Alert.alert('Limit Reached', 'You can select up to 5 items to score.');
        return prev;
      }
      return [...prev, id];
    });
    setScoreResult(null); // Reset score if items change
  };

  const handleScore = async () => {
    if (selectedIds.length < 2) {
      Alert.alert('Not enough items', 'Please select at least 2 items to score.');
      return;
    }

    setIsScoring(true);
    setScoreResult(null);
    setSavedOutfitId(null);

    const selectedItems = items.filter((i) => selectedIds.includes(i.id));
    const imageUrls = selectedItems.map((i) => i.clean_image_url ?? i.image_url);

    try {
      const result = await scoreOutfit(imageUrls);
      if (result.success && result.compatibility_score !== undefined) {
        setScoreResult({
          compatibility_score: result.compatibility_score,
          breakdown: result.breakdown,
        });
      } else {
        Alert.alert('Scoring failed', result.error ?? 'Could not calculate score.');
      }
    } finally {
      setIsScoring(false);
    }
  };

  const handleSave = () => {
    if (!scoreResult || !user?.id) return;
    setOutfitName('');
    setSaveModal(true);
  };

  const confirmSave = async () => {
    if (!user?.id || !scoreResult) return;
    setSaveModal(false);
    setIsSaving(true);
    const selectedItems = items.filter((i) => selectedIds.includes(i.id));
    const outfitItems = selectedItems.map((item) => {
      const cat = (item.category ?? '').toLowerCase();
      let position = 'top';
      if (['trousers','jeans','skirt','shorts','leggings','chinos'].some((k) => cat.includes(k))) position = 'bottom';
      else if (['shoe','boot','sneaker','sandal','loafer'].some((k) => cat.includes(k))) position = 'shoes';
      else if (['jacket','coat','blazer'].some((k) => cat.includes(k))) position = 'outerwear';
      return { item_id: item.id, position };
    });
    try {
      const result = await saveOutfit({
        userId: user.id,
        name: outfitName.trim() || undefined,
        compatibilityScore: scoreResult.compatibility_score,
        overallScore: scoreResult.compatibility_score,
        items: outfitItems,
      });
      if (result) {
        setSavedOutfitId(result.id);
        Alert.alert('Outfit Saved! 🎉', outfitName.trim() ? `"${outfitName.trim()}" has been saved.` : 'Outfit saved to your collection!');
      } else {
        Alert.alert('Error', 'Could not save outfit. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Selected Items Bar */}
      <View style={styles.selectionBar}>
        <Text style={styles.selectionTitle}>Selected ({selectedIds.length}/5)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectedScroll}>
          {selectedIds.length === 0 ? (
            <Text style={styles.noSelectionText}>Tap items below to add them to your outfit</Text>
          ) : (
            selectedIds.map((id) => {
              const item = items.find((i) => i.id === id);
              if (!item) return null;
              return (
                <View key={item.id} style={styles.selectedThumbWrapper}>
                  <Image source={{ uri: item.clean_image_url ?? item.image_url }} style={styles.selectedThumb} />
                  <TouchableOpacity
                    style={styles.removeSelectedBtn}
                    onPress={() => toggleItem(item.id)}
                  >
                    <Ionicons name="close-circle" size={16} color={Colors.error} />
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </ScrollView>
      </View>

      {/* Wardrobe Grid */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.gridContent}>
        <Text style={styles.sectionTitle}>Your Wardrobe</Text>
        <View style={styles.grid}>
          {items.map((item, index) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <Animated.View
                key={item.id}
                entering={FadeIn.delay(index * 30).duration(300)}
                layout={Layout.springify()}
                style={styles.gridItemContainer}
              >
                <TouchableOpacity
                  style={[styles.gridItem, isSelected && styles.gridItemSelected]}
                  onPress={() => toggleItem(item.id)}
                  activeOpacity={0.8}
                >
                  <Image source={{ uri: item.clean_image_url ?? item.image_url }} style={styles.itemImage} resizeMode="cover" />
                  {isSelected && (
                    <View style={styles.checkBadge}>
                      <Ionicons name="checkmark" size={16} color="#fff" />
                    </View>
                  )}
                  {/* Overlay for unselected when max reached */}
                  {!isSelected && selectedIds.length >= 5 && (
                    <View style={styles.disabledOverlay} />
                  )}
                </TouchableOpacity>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>

      {/* Footer Area (Score Result + CTA) */}
      <View style={styles.footer}>
        {scoreResult && (
          <Animated.View entering={FadeIn.duration(400)} style={styles.resultCard}>
            <Text style={styles.resultTitle}>Outfit Compatibility</Text>
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreValue, { color: scoreResult.compatibility_score >= 0.7 ? Colors.success : Colors.warning }]}>
                {Math.round(scoreResult.compatibility_score * 100)}%
              </Text>
              <Text style={styles.scoreLabel}>Match Score</Text>
            </View>
            {/* Breakdown sub-scores */}
            {scoreResult.breakdown && (
              <View style={styles.breakdownRow}>
                {Object.entries(scoreResult.breakdown).map(([key, val]) => (
                  <View key={key} style={styles.breakdownItem}>
                    <Text style={styles.breakdownLabel}>{key.replace(/_/g, ' ')}</Text>
                    <Text style={[styles.breakdownVal, { color: (val as number) >= 0.7 ? Colors.success : Colors.warning }]}>
                      {Math.round((val as number) * 100)}%
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {/* Save button */}
            {!savedOutfitId && (
              <TouchableOpacity
                style={styles.saveOutfitBtn}
                onPress={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="bookmark-outline" size={15} color="#fff" />
                )}
                <Text style={styles.saveOutfitText}>Save Outfit</Text>
              </TouchableOpacity>
            )}
            {savedOutfitId && (
              <View style={styles.savedConfirm}>
                <Ionicons name="checkmark-circle" size={16} color={Colors.success} />
                <Text style={styles.savedConfirmText}>Saved to your collection</Text>
              </View>
            )}
          </Animated.View>
        )}

        <TouchableOpacity
          style={[styles.scoreBtn, selectedIds.length < 2 && styles.scoreBtnDisabled]}
          onPress={handleScore}
          disabled={selectedIds.length < 2 || isScoring}
          activeOpacity={0.85}
        >
          <LinearGradient
            colors={selectedIds.length >= 2 ? Gradients.hero : ['#2A2A45', '#2A2A45']}
            style={styles.scoreGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            {isScoring ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Ionicons name="calculator-outline" size={18} color={selectedIds.length >= 2 ? '#fff' : Colors.textMuted} />
            )}
            <Text style={[styles.scoreBtnText, selectedIds.length < 2 && { color: Colors.textMuted }]}>
              {isScoring ? 'Calculating...' : 'Score Outfit'}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </SafeAreaView>

    {/* Save Name Modal */}
    <Modal visible={saveModal} transparent animationType="fade" onRequestClose={() => setSaveModal(false)}>
      <Pressable style={builderModalStyles.overlay} onPress={() => setSaveModal(false)}>
        <View style={builderModalStyles.sheet}>
          <Text style={builderModalStyles.title}>Name this outfit</Text>
          <Text style={builderModalStyles.sub}>Optional — leave blank to save without a name</Text>
          <TextInput
            style={builderModalStyles.input}
            placeholder="e.g. Monday Work Look"
            placeholderTextColor={Colors.textMuted}
            value={outfitName}
            onChangeText={setOutfitName}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={confirmSave}
          />
          <View style={builderModalStyles.actions}>
            <TouchableOpacity style={builderModalStyles.cancelBtn} onPress={() => setSaveModal(false)}>
              <Text style={builderModalStyles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={builderModalStyles.confirmBtn} onPress={confirmSave}>
              <LinearGradient colors={Gradients.hero} style={builderModalStyles.confirmGrad}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Text style={builderModalStyles.confirmText}>Save</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </Pressable>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  selectionBar: {
    padding: Spacing.lg,
    backgroundColor: Colors.bgCard,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  selectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  selectedScroll: { minHeight: 60 },
  noSelectionText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    marginTop: 10,
    fontStyle: 'italic',
  },
  selectedThumbWrapper: {
    width: 60,
    height: 60,
    marginRight: Spacing.md,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgElevated,
  },
  selectedThumb: {
    width: '100%',
    height: '100%',
    borderRadius: BorderRadius.md,
  },
  removeSelectedBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: '#fff',
    borderRadius: 10,
  },
  gridContent: { padding: Spacing.lg },
  sectionTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -Spacing.xs,
  },
  gridItemContainer: {
    width: '33.33%',
    padding: Spacing.xs,
  },
  gridItem: {
    aspectRatio: 0.8,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    backgroundColor: Colors.bgCard,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  gridItemSelected: { borderColor: Colors.primary },
  itemImage: { width: '100%', height: '100%' },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  footer: {
    padding: Spacing.xl,
    backgroundColor: Colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  resultCard: {
    backgroundColor: Colors.bgElevated,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  resultTitle: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: Spacing.sm,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
  },
  scoreValue: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 32,
  },
  scoreLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
  },
  scoreBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
  },
  scoreBtnDisabled: { opacity: 0.7 },
  scoreGradient: {
    height: 54,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  scoreBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
  // Score breakdown
  breakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    width: '100%',
  },
  breakdownItem: {
    alignItems: 'center',
    flex: 1,
    minWidth: 70,
    backgroundColor: Colors.bg,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
  },
  breakdownLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 9,
    color: Colors.textMuted,
    textTransform: 'capitalize',
    textAlign: 'center',
    marginBottom: 2,
  },
  breakdownVal: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
  },
  // Save outfit
  saveOutfitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.md,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
  },
  saveOutfitText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: '#fff',
  },
  savedConfirm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  savedConfirmText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.success,
  },
});

const builderModalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing['2xl'],
  },
  sheet: {
    width: '100%',
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.xl,
    padding: Spacing.xl,
  },
  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  sub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
    marginBottom: Spacing.lg,
  },
  input: {
    backgroundColor: Colors.bgElevated,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    color: Colors.textPrimary,
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  actions: { flexDirection: 'row', gap: Spacing.md },
  cancelBtn: {
    flex: 1,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.bgElevated,
    alignItems: 'center',
  },
  cancelText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  confirmBtn: { flex: 2, borderRadius: BorderRadius.md, overflow: 'hidden' },
  confirmGrad: {
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: '#fff',
  },
});

