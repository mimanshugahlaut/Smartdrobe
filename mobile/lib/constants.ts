// SmartDrobe Design System
// All colors, typography, spacing, and shadow tokens

export const Colors = {
  // Brand palette
  primary:        '#7C5CBF',   // Deep purple
  primaryLight:   '#9D7FD4',
  primaryDark:    '#5B3E99',
  accent:         '#E8A0BF',   // Soft pink
  accentLight:    '#F2C4D8',

  // Backgrounds (dark mode)
  bg:             '#0D0D1A',   // Near-black with blue tint
  bgCard:         '#1A1A2E',   // Card background
  bgElevated:     '#16213E',   // Slightly elevated surfaces
  bgSheet:        '#1E1E35',   // Bottom sheets

  // Text
  textPrimary:    '#F0F0FF',
  textSecondary:  '#A0A0C0',
  textMuted:      '#606080',
  textOnPrimary:  '#FFFFFF',

  // Status colors
  success:        '#4CAF88',
  warning:        '#F5A623',
  error:          '#E05C5C',
  info:           '#5BA4CF',

  // Formality colors (1–5 scale)
  formalityColors: ['#4CAF88', '#5BA4CF', '#7C5CBF', '#F5A623', '#E8A0BF'],

  // Season colors
  summer:         '#F5A623',
  winter:         '#5BA4CF',
  springAutumn:   '#4CAF88',
  allSeason:      '#9D7FD4',

  // Borders and dividers
  border:         '#2A2A45',
  borderLight:    '#35355A',

  // Overlays
  overlay:        'rgba(0, 0, 0, 0.6)',
  glassBg:        'rgba(255, 255, 255, 0.05)',
  glassBorder:    'rgba(255, 255, 255, 0.1)',
} as const;

export const Typography = {
  fontFamily: {
    regular:  'Inter_400Regular',
    medium:   'Inter_500Medium',
    semiBold: 'Inter_600SemiBold',
    bold:     'Inter_700Bold',
    black:    'Inter_900Black',
  },
  fontSize: {
    xs:   11,
    sm:   13,
    base: 15,
    md:   17,
    lg:   20,
    xl:   24,
    '2xl': 28,
    '3xl': 34,
    '4xl': 42,
  },
  lineHeight: {
    tight:   1.2,
    normal:  1.5,
    relaxed: 1.75,
  },
} as const;

export const Spacing = {
  xs:  4,
  sm:  8,
  md:  12,
  lg:  16,
  xl:  24,
  '2xl': 32,
  '3xl': 48,
  '4xl': 64,
} as const;

export const BorderRadius = {
  sm:   8,
  md:   12,
  lg:   16,
  xl:   24,
  full: 9999,
} as const;

export const Shadows = {
  sm: {
    shadowColor: '#7C5CBF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  md: {
    shadowColor: '#7C5CBF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  lg: {
    shadowColor: '#7C5CBF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
} as const;

// Gradient presets
export const Gradients = {
  primary:    ['#7C5CBF', '#5B3E99'] as [string, string],
  accent:     ['#E8A0BF', '#C47FA0'] as [string, string],
  dark:       ['#1A1A2E', '#0D0D1A'] as [string, string],
  card:       ['#1E1E35', '#1A1A2E'] as [string, string],
  success:    ['#4CAF88', '#2D8A65'] as [string, string],
  warning:    ['#F5A623', '#D4891E'] as [string, string],
  hero:       ['#7C5CBF', '#E8A0BF'] as [string, string],
} as const;

// Formality label helpers
export const FORMALITY_LABELS: Record<number, string> = {
  1: 'Gym / Lounge',
  2: 'Casual',
  3: 'Smart Casual',
  4: 'Business',
  5: 'Formal',
};

export const SEASON_LABELS: Record<string, string> = {
  summer:       'Summer',
  winter:       'Winter',
  spring_autumn: 'Spring/Autumn',
  all_season:   'All Season',
};

export const CATEGORY_ICONS: Record<string, string> = {
  shirt:    'shirt',
  't-shirt': 'shirt-outline',
  jacket:   'jacket',
  coat:     'coat',
  dress:    'dress',
  trousers: 'trousers',
  jeans:    'trousers',
  shoes:    'footsteps',
  bag:      'bag',
  hat:      'hat',
};
