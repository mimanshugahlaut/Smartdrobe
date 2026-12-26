import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  FlatList,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeInRight } from 'react-native-reanimated';
import { Colors, Typography, Spacing, BorderRadius, Gradients } from '../../lib/constants';

const { width } = Dimensions.get('window');

interface OnboardingSlide {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  emoji: string;
  title: string;
  subtitle: string;
  features: string[];
  gradient: [string, string];
}

const SLIDES: OnboardingSlide[] = [
  {
    id: '1',
    icon: 'shirt-outline',
    emoji: '👗',
    title: 'Smart Wardrobe',
    subtitle: 'AI-powered clothing management',
    features: [
      'Photograph any garment to add it',
      'AI detects category, color & pattern',
      'Background removed automatically',
    ],
    gradient: ['#7C5CBF', '#5B3E99'],
  },
  {
    id: '2',
    icon: 'sparkles-outline',
    emoji: '✨',
    title: 'AI Outfit Styling',
    subtitle: 'Never wonder "what to wear" again',
    features: [
      'Weather-aware outfit suggestions',
      'Occasion-based recommendations',
      'Compatibility scoring between items',
    ],
    gradient: ['#E8A0BF', '#C47FA0'],
  },
  {
    id: '3',
    icon: 'person-outline',
    emoji: '🪞',
    title: 'Virtual Try-On',
    subtitle: 'See clothes on you before wearing them',
    features: [
      'Upload a full-body photo',
      'Try on any garment from your wardrobe',
      'Powered by IDM-VTON AI',
    ],
    gradient: ['#4CAF88', '#2D8A65'],
  },
  {
    id: '4',
    icon: 'trending-up-outline',
    emoji: '📈',
    title: 'Fashion Trends',
    subtitle: 'Stay ahead of the curve',
    features: [
      'Real-time Google Trends data',
      'Category-based trend tracking',
      'Discover what\'s rising and falling',
    ],
    gradient: ['#F5A623', '#D4891E'],
  },
];

export default function OnboardingScreen() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);

  const goNext = () => {
    if (currentIndex < SLIDES.length - 1) {
      flatListRef.current?.scrollToIndex({ index: currentIndex + 1 });
      setCurrentIndex(currentIndex + 1);
    } else {
      router.replace('/(auth)/register');
    }
  };

  const skip = () => {
    router.replace('/(auth)/login');
  };

  const renderSlide = ({ item, index }: { item: OnboardingSlide; index: number }) => (
    <View style={[styles.slide, { width }]}>
      {/* Icon circle */}
      <Animated.View entering={FadeIn.delay(200).duration(500)}>
        <LinearGradient colors={item.gradient} style={styles.iconCircle}>
          <Text style={styles.slideEmoji}>{item.emoji}</Text>
        </LinearGradient>
      </Animated.View>

      {/* Title */}
      <Animated.Text entering={FadeInDown.delay(300).duration(400)} style={styles.slideTitle}>
        {item.title}
      </Animated.Text>
      <Animated.Text entering={FadeInDown.delay(400).duration(400)} style={styles.slideSubtitle}>
        {item.subtitle}
      </Animated.Text>

      {/* Features */}
      <View style={styles.featuresList}>
        {item.features.map((feature, i) => (
          <Animated.View
            key={i}
            entering={FadeInRight.delay(500 + i * 100).duration(400)}
            style={styles.featureRow}
          >
            <View style={[styles.featureDot, { backgroundColor: item.gradient[0] }]} />
            <Text style={styles.featureText}>{feature}</Text>
          </Animated.View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#1A0A2E', '#0D0D1A', '#0D0D1A']}
        style={StyleSheet.absoluteFill}
      />

      {/* Decorative orbs */}
      <View style={[styles.orb, { backgroundColor: SLIDES[currentIndex].gradient[0] }]} />

      {/* Skip button */}
      <TouchableOpacity style={styles.skipBtn} onPress={skip}>
        <Text style={styles.skipText}>Skip</Text>
      </TouchableOpacity>

      {/* Slides */}
      <FlatList
        ref={flatListRef}
        data={SLIDES}
        renderItem={renderSlide}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / width);
          setCurrentIndex(idx);
        }}
      />

      {/* Bottom section */}
      <View style={styles.bottom}>
        {/* Dots */}
        <View style={styles.dotsRow}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                i === currentIndex && [styles.dotActive, { backgroundColor: SLIDES[currentIndex].gradient[0] }],
              ]}
            />
          ))}
        </View>

        {/* CTA */}
        <TouchableOpacity style={styles.ctaBtn} onPress={goNext} activeOpacity={0.85}>
          <LinearGradient
            colors={SLIDES[currentIndex].gradient}
            style={styles.ctaGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <Text style={styles.ctaText}>
              {currentIndex === SLIDES.length - 1 ? 'Get Started' : 'Next'}
            </Text>
            <Ionicons
              name={currentIndex === SLIDES.length - 1 ? 'arrow-forward' : 'chevron-forward'}
              size={18}
              color="#fff"
            />
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  orb: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    opacity: 0.08,
    top: -50,
    right: -80,
  },
  skipBtn: {
    position: 'absolute',
    top: 60,
    right: Spacing.xl,
    zIndex: 10,
    padding: Spacing.sm,
  },
  skipText: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  slide: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing['2xl'],
  },
  iconCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing['2xl'],
  },
  slideEmoji: { fontSize: 52 },
  slideTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['3xl'],
    color: Colors.textPrimary,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  slideSubtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing['2xl'],
  },
  featuresList: { gap: Spacing.lg, width: '100%', maxWidth: 320 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  featureDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  featureText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    flex: 1,
  },
  bottom: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing['3xl'],
    gap: Spacing.xl,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  dotActive: {
    width: 24,
    borderRadius: 4,
  },
  ctaBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
  },
  ctaGradient: {
    height: 56,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  ctaText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
});
