import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useWardrobeStore } from '../../stores/wardrobeStore';
import { virtualTryOn } from '../../lib/api';
import { Colors, Typography, Spacing, BorderRadius, Gradients, Shadows } from '../../lib/constants';

export default function TryOnScreen() {
  const { items } = useWardrobeStore();
  const [personImageUri, setPersonImageUri] = useState<string | null>(null);
  const [selectedGarmentId, setSelectedGarmentId] = useState<string | null>(null);
  const [resultBase64, setResultBase64] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const PROCESSING_STEPS = ['Uploading images…', 'Running AI try-on…', 'Rendering result…'];

  // Cycle through processing steps while active
  useEffect(() => {
    if (!isProcessing) { setProcessingStep(0); return; }
    const interval = setInterval(() => {
      setProcessingStep((prev) => Math.min(prev + 1, PROCESSING_STEPS.length - 1));
    }, 8000);
    return () => clearInterval(interval);
  }, [isProcessing]);

  const selectedGarment = items.find((i) => i.id === selectedGarmentId);

  const pickPersonPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    if (!result.canceled && result.assets?.[0]) {
      setPersonImageUri(result.assets[0].uri);
      setResultBase64(null);
    }
  };

  const handleTryOn = async () => {
    if (!personImageUri || !selectedGarment) {
      Alert.alert('Missing input', 'Please select a person photo and a garment');
      return;
    }

    setIsProcessing(true);
    setResultBase64(null);

    try {
      const garmentUri = selectedGarment.clean_image_url ?? selectedGarment.image_url;
      const result = await virtualTryOn(personImageUri, garmentUri);

      if (result.success && result.result_image_base64) {
        setResultBase64(result.result_image_base64);
      } else {
        Alert.alert('Try-on failed', result.error ?? 'Something went wrong');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveToPhotos = async () => {
    if (!resultBase64) return;
    setIsSaving(true);
    try {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Please grant photo library access to save images.');
        return;
      }

      const fileUri = `${FileSystem.cacheDirectory}smartdrobe_tryon_${Date.now()}.png`;
      await FileSystem.writeAsStringAsync(fileUri, resultBase64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      await MediaLibrary.saveToLibraryAsync(fileUri);
      Alert.alert('Saved! 📸', 'Try-on result saved to your photo library.');
    } catch (err) {
      console.error('Save to photos failed:', err);
      Alert.alert('Save failed', 'Could not save the image. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Header */}
        <Animated.View entering={FadeInDown.duration(400)} style={styles.header}>
          <Text style={styles.headerTitle}>Virtual Try-On</Text>
          <Text style={styles.headerSubtitle}>See how clothes look on you</Text>
        </Animated.View>

        {/* Step 1 — Person Photo */}
        <Animated.View entering={FadeInDown.delay(100).duration(400)}>
          <View style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNum}>1</Text>
              </View>
              <Text style={styles.stepTitle}>Your photo</Text>
            </View>
            <TouchableOpacity style={styles.photoPickerBtn} onPress={pickPersonPhoto} activeOpacity={0.85}>
              {personImageUri ? (
                <Image source={{ uri: personImageUri }} style={styles.personPreview} resizeMode="cover" />
              ) : (
                <LinearGradient colors={['#1E1E35', '#16213E']} style={styles.placeholderGradient}>
                  <Ionicons name="person-add-outline" size={40} color={Colors.textMuted} />
                  <Text style={styles.placeholderText}>Tap to select full-body photo</Text>
                  <Text style={styles.placeholderSub}>Clear background works best</Text>
                </LinearGradient>
              )}
            </TouchableOpacity>
            {personImageUri && (
              <TouchableOpacity style={styles.changeBtn} onPress={pickPersonPhoto}>
                <Text style={styles.changeBtnText}>Change photo</Text>
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>

        {/* Step 2 — Select Garment */}
        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <View style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNum}>2</Text>
              </View>
              <Text style={styles.stepTitle}>Select garment from wardrobe</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.garmentScroll}>
              {items.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.garmentThumb,
                    selectedGarmentId === item.id && styles.garmentThumbSelected,
                  ]}
                  onPress={() => {
                    setSelectedGarmentId(item.id);
                    setResultBase64(null);
                  }}
                  activeOpacity={0.8}
                >
                  <Image
                    source={{ uri: item.clean_image_url ?? item.image_url }}
                    style={styles.garmentImage}
                    resizeMode="cover"
                  />
                  {selectedGarmentId === item.id && (
                    <View style={styles.garmentSelectedBadge}>
                      <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                    </View>
                  )}
                </TouchableOpacity>
              ))}
              {items.length === 0 && (
                <Text style={styles.noItemsText}>Add items to your wardrobe first</Text>
              )}
            </ScrollView>
          </View>
        </Animated.View>


        {/* Try On Button */}
        <Animated.View entering={FadeInDown.delay(300).duration(400)}>
          <TouchableOpacity
            style={[styles.tryOnBtn, (!personImageUri || !selectedGarmentId) && styles.tryOnBtnDisabled]}
            onPress={handleTryOn}
            disabled={!personImageUri || !selectedGarmentId || isProcessing}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={personImageUri && selectedGarmentId ? Gradients.hero : ['#2A2A45', '#2A2A45']}
              style={styles.tryOnGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              {isProcessing ? (
                <>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.tryOnText}>{PROCESSING_STEPS[processingStep]}</Text>
                </>
              ) : (
                <>
                  <Ionicons name="shirt" size={18} color={personImageUri && selectedGarmentId ? '#fff' : Colors.textMuted} />
                  <Text style={[styles.tryOnText, (!personImageUri || !selectedGarmentId) && { color: Colors.textMuted }]}>
                    Try On
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>

        {/* Note */}
        <View style={styles.noteBox}>
          <Ionicons name="time-outline" size={14} color={Colors.info} />
          <Text style={styles.noteText}>
            Powered by IDM-VTON. Processing takes 15–30 seconds. Requires HuggingFace API token.
          </Text>
        </View>

        {/* Result */}
        {resultBase64 && (
          <Animated.View entering={FadeInUp.duration(500)} style={styles.resultCard}>
            <Text style={styles.resultTitle}>✨ Try-On Result</Text>
            <Image
              source={{ uri: `data:image/png;base64,${resultBase64}` }}
              style={styles.resultImage}
              resizeMode="contain"
            />
            <TouchableOpacity style={styles.saveBtn} onPress={handleSaveToPhotos} disabled={isSaving}>
              {isSaving ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Ionicons name="download-outline" size={18} color={Colors.primary} />
              )}
              <Text style={styles.saveBtnText}>{isSaving ? 'Saving…' : 'Save to Photos'}</Text>
            </TouchableOpacity>
          </Animated.View>
        )}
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
  stepCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNum: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
    color: '#fff',
  },
  stepTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  photoPickerBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    height: 200,
  },
  personPreview: { width: '100%', height: '100%' },
  placeholderGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  placeholderText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  placeholderSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textMuted,
  },
  changeBtn: { alignSelf: 'center', marginTop: Spacing.sm },
  changeBtnText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.primaryLight,
  },
  garmentScroll: { marginTop: Spacing.sm },
  garmentThumb: {
    width: 80,
    height: 100,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    marginRight: Spacing.sm,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  garmentThumbSelected: { borderColor: Colors.primary },
  garmentImage: { width: '100%', height: '100%' },
  garmentSelectedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 10,
  },
  noItemsText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
    padding: Spacing.lg,
  },
  tryOnBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    marginBottom: Spacing.md,
  },
  tryOnBtnDisabled: { opacity: 0.7 },
  tryOnGradient: {
    height: 54,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tryOnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: `${Colors.info}15`,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.xl,
  },
  noteText: {
    flex: 1,
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.info,
  },
  resultCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.primary,
    alignItems: 'center',
    gap: Spacing.md,
  },
  resultTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  resultImage: {
    width: '100%',
    height: 400,
    borderRadius: BorderRadius.md,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  saveBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primary,
  },
});
