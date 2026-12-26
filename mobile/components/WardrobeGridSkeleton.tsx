/**
 * WardrobeGridSkeleton.tsx
 * Pre-built 2-column grid skeleton that matches the wardrobe screen layout.
 */
import React from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import { SkeletonBox } from './Skeleton';
import { Colors, Spacing, BorderRadius } from '../lib/constants';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - Spacing.lg * 2 - Spacing.md) / 2;

function GridCardSkeleton() {
  return (
    <SkeletonBox
      width={CARD_WIDTH}
      height={CARD_WIDTH / 0.75}
      borderRadius={BorderRadius.lg}
    />
  );
}

export function WardrobeGridSkeleton({ count = 6 }: { count?: number }) {
  const pairs = Math.ceil(count / 2);
  return (
    <View style={styles.grid}>
      {Array.from({ length: pairs }).map((_, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          <GridCardSkeleton />
          {rowIdx * 2 + 1 < count && <GridCardSkeleton />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
