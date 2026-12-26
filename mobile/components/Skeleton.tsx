/**
 * Skeleton.tsx — Reusable shimmer skeleton primitives
 * Uses Reanimated's withRepeat + withTiming for a smooth pulse effect
 * matching SmartDrobe's dark theme.
 */
import React, { useEffect } from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Colors, BorderRadius } from '../lib/constants';

// ─── Shared animation hook ────────────────────────────────────────────────────

function useShimmer() {
  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, []);

  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

// ─── Primitive components ─────────────────────────────────────────────────────

interface SkeletonBoxProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}

/** Rectangular skeleton placeholder */
export function SkeletonBox({
  width = '100%',
  height = 16,
  borderRadius = BorderRadius.sm,
  style,
}: SkeletonBoxProps) {
  const shimmerStyle = useShimmer();

  return (
    <Animated.View
      style={[
        { width: width as any, height, borderRadius, backgroundColor: Colors.bgElevated },
        shimmerStyle,
        style,
      ]}
    />
  );
}

/** Circular skeleton placeholder (avatars, icons) */
export function SkeletonCircle({ size = 44, style }: { size?: number; style?: ViewStyle }) {
  const shimmerStyle = useShimmer();

  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: Colors.bgElevated },
        shimmerStyle,
        style,
      ]}
    />
  );
}

/** Multi-line text placeholder */
export function SkeletonText({
  lines = 2,
  lineHeight = 14,
  gap = 8,
  lastLineWidth = '65%',
}: {
  lines?: number;
  lineHeight?: number;
  gap?: number;
  lastLineWidth?: string;
}) {
  return (
    <View style={{ gap }}>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonBox
          key={i}
          width={i === lines - 1 && lines > 1 ? lastLineWidth : '100%'}
          height={lineHeight}
          borderRadius={6}
        />
      ))}
    </View>
  );
}

/** Card-shaped skeleton with configurable inner content placeholder */
export function SkeletonCard({
  height = 120,
  borderRadius = BorderRadius.lg,
  style,
}: {
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}) {
  const shimmerStyle = useShimmer();
  return (
    <Animated.View
      style={[
        {
          height,
          borderRadius,
          backgroundColor: Colors.bgCard,
          borderWidth: 1,
          borderColor: Colors.border,
          overflow: 'hidden',
        },
        shimmerStyle,
        style,
      ]}
    />
  );
}
