import React, { useEffect, type ReactElement } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

export function Screen({ children, scroll = true, contentStyle, overlay, refreshControl }: { children: React.ReactNode; scroll?: boolean; contentStyle?: ViewStyle; overlay?: React.ReactNode; refreshControl?: ReactElement<any> }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const content = <View style={[styles.content, { maxWidth: 840, paddingBottom: insets.bottom + 118 }, contentStyle]}>{children}</View>;
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}><BetaBanner />{scroll ? <ScrollView showsVerticalScrollIndicator={false} refreshControl={refreshControl} contentContainerStyle={styles.scroll}>{content}</ScrollView> : content}{overlay}</SafeAreaView>;
}

export function BetaBanner() {
  const colors = useColors();
  return <View style={[styles.betaBanner, { backgroundColor: colors.secondary }]}><Text numberOfLines={1} style={[styles.betaBannerText, { color: colors.secondaryForeground }]}>Você foi escolhido para testar o beta do ELO.</Text></View>;
}

export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: ViewStyle }) {
  const opacity = useSharedValue(0);
  const y = useSharedValue(14);
  useEffect(() => {
    opacity.value = withDelay(delay, withTiming(1, { duration: 420 }));
    y.value = withDelay(delay, withSpring(0, { damping: 18, stiffness: 150 }));
  }, [delay, opacity, y]);
  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

export function PressableScale({ children, onPress, style, testID }: { children: React.ReactNode; onPress?: () => void; style?: ViewStyle; testID?: string }) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={animatedStyle}><Pressable testID={testID} onPress={onPress} onPressIn={() => { scale.value = withSpring(0.97, { damping: 14 }); }} onPressOut={() => { scale.value = withSpring(1, { damping: 14 }); }} style={[style, styles.pressable]}>{children}</Pressable></Animated.View>;
}

export function GlassCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, shadowColor: colors.foreground }, style]}>{children}</View>;
}

export function BrandHeader({ eyebrow = 'ELO CRIANÇA', title, subtitle, animateLogo = false }: { eyebrow?: string; title: string; subtitle?: string; animateLogo?: boolean }) {
  const colors = useColors();
  const logoProgress = useSharedValue(0);
  useEffect(() => {
    if (animateLogo) logoProgress.value = withRepeat(withSequence(withTiming(1, { duration: 520 }), withTiming(0, { duration: 520 })), -1, false);
  }, [animateLogo, logoProgress]);
  const logoStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 - logoProgress.value * 0.16 }] }));
  return <View style={styles.header}><View style={styles.brandLine}><Animated.View style={animateLogo ? logoStyle : undefined}><View style={[styles.brandMark, { width: 40 }]}><View style={[styles.brandCircle, { borderColor: colors.primary }]} /><View style={[styles.brandCircle, styles.brandCircleRight, { borderColor: colors.primary }]} /></View></Animated.View><Text style={[styles.brandName, { color: colors.foreground }]}>{eyebrow}</Text></View><Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>{subtitle ? <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}</View>;
}

export function Pill({ children, color }: { children: React.ReactNode; color?: string }) {
  const colors = useColors();
  return <View style={[styles.pill, { backgroundColor: color ?? colors.accent }]}><Text style={[styles.pillText, { color: colors.accentForeground }]}>{children}</Text></View>;
}

export function Metric({ emoji, value, label }: { emoji: string; value: string; label: string }) {
  const colors = useColors();
  return <GlassCard style={styles.metric}><Text style={styles.emoji}>{emoji}</Text><Text style={[styles.metricValue, { color: colors.foreground }]}>{value}</Text><Text style={[styles.metricLabel, { color: colors.mutedForeground }]}>{label}</Text></GlassCard>;
}

export function RowIcon({ emoji, color }: { emoji: string; color?: string }) {
  const colors = useColors();
  return <View style={[styles.rowIcon, { backgroundColor: color ?? colors.accent }]}><Text style={styles.rowEmoji}>{emoji}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  betaBanner: { width: '100%', minHeight: 34, paddingHorizontal: 18, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  betaBannerText: { fontSize: 12, lineHeight: 16, fontWeight: '700', textAlign: 'center' },
  scroll: { alignItems: 'center' },
  content: { width: '100%', paddingHorizontal: 20, paddingTop: 18 },
  header: { marginBottom: 24 },
  brandLine: { height: 30, flexDirection: 'row', alignItems: 'center', position: 'relative' },
  brandMark: { height: 30, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' },
  brandCircle: { width: 24, height: 24, borderWidth: 2.5, borderRadius: 12 },
  brandCircleRight: { marginLeft: -8 },
  brandName: { marginLeft: 10, fontSize: 14, fontWeight: '800', letterSpacing: 1 },
  title: { marginTop: 24, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1 },
  subtitle: { marginTop: 8, fontSize: 15, lineHeight: 22 },
  card: { borderWidth: 1, borderRadius: 24, padding: 18, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.06, shadowRadius: 24, elevation: 2 },
  pressable: { borderRadius: 24 },
  pill: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  metric: { flex: 1, minWidth: 100, padding: 14 },
  emoji: { fontSize: 22 },
  metricValue: { marginTop: 12, fontSize: 24, fontWeight: '800' },
  metricLabel: { marginTop: 2, fontSize: 12 },
  rowIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  rowEmoji: { fontSize: 20 },
});