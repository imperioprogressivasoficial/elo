import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { getGetDashboardQueryKey, useGetDashboard } from '@workspace/api-client-react';
import { FadeIn, GlassCard, BrandHeader, Metric, Pill, PressableScale, RowIcon, Screen } from '@/components/MobileUI';
import { EmptyState, ErrorState, LoadingState } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { objectSource } from '@/lib/uploads';

const routineEmoji: Record<string, string> = { school: '🎒', care: '💊', exit: '🚪', activity: '⚽', routine: '🗓️' };

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const [quickOpen, setQuickOpen] = useState(false);
  const query = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey() } });
  if (query.isLoading) return <Screen><LoadingState label="Organizando seu dia..." /></Screen>;
  if (query.isError || !query.data) return <Screen><ErrorState onRetry={() => void query.refetch()} /></Screen>;
  const data = query.data;
  const firstName = data.user.name.split(' ')[0] || 'por aqui';
  const responsibleMembers = [data.user, ...data.familyMembers.filter(member => member.id !== data.user.id)];
  const familyAvatars = [
    ...responsibleMembers.map(member => ({ id: `adult-${member.id}`, name: member.name, photoUrl: member.photoUrl, background: colors.accent })),
    ...data.children.map(child => ({ id: `child-${child.id}`, name: child.preferredName || child.name, photoUrl: child.photoUrl, background: child.accent || colors.secondary })),
  ];

  const go = (path: string) => { setQuickOpen(false); router.push(path as never); };

  return <Screen refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />} overlay={<QuickActions open={quickOpen} onToggle={() => setQuickOpen(value => !value)} onNavigate={go} />}>
    <FadeIn><View style={styles.familyTopRow}><Pressable accessibilityRole="button" accessibilityLabel="Abrir círculo da família" testID="button-home-family" onPress={() => go('/(tabs)/menu')} style={({ pressed }) => [styles.familySummary, { opacity: pressed ? 0.78 : 1 }]}><View style={styles.familyAvatars}>{familyAvatars.slice(0, 4).map((member, index) => <FamilyAvatar key={member.id} name={member.name} photoUrl={member.photoUrl} background={member.background} featured={index === 0} />)}{familyAvatars.length > 4 ? <View style={[styles.moreAvatar, { backgroundColor: colors.primary, borderColor: colors.background }]}><Text style={[styles.moreAvatarText, { color: colors.primaryForeground }]}>+{familyAvatars.length - 4}</Text></View> : null}</View><View style={styles.familyCopy}><Text style={[styles.familyLabel, { color: colors.foreground }]}>Meu círculo</Text><Text style={[styles.familyMeta, { color: colors.mutedForeground }]}>{familyAvatars.length} {familyAvatars.length === 1 ? 'pessoa' : 'pessoas'} da família</Text></View></Pressable></View></FadeIn>
    <FadeIn delay={40}><BrandHeader title={`Bom dia, ${firstName}.`} subtitle="Tudo que importa para cuidar bem, em um só lugar." /></FadeIn>
    <FadeIn delay={80}><GlassCard style={[styles.hero, { backgroundColor: colors.primary }]}>
      <View style={styles.heroOrb} /><Pill color={colors.secondary}>hoje merece presença</Pill>
      <Text style={[styles.heroTitle, { color: colors.primaryForeground }]}>Cuidar também é deixar tudo preparado.</Text>
      <Text style={[styles.heroText, { color: colors.primaryForeground }]}>Revise a rotina e compartilhe só o essencial quando alguém precisar estar por perto.</Text>
    </GlassCard></FadeIn>
    <FadeIn delay={150}><View style={styles.metrics}><Metric emoji="🧒" value={String(data.children.length)} label="crianças" /><Metric emoji="🛡️" value={String(data.activeShares)} label="acessos ativos" /><Metric emoji="🌿" value={String(data.pendingCount)} label="pendências" /></View></FadeIn>
    <FadeIn delay={185}><PressableScale onPress={() => go('/(tabs)/routine')} testID="button-home-planner">
      <GlassCard style={styles.plannerCard}>
        <View style={styles.plannerHeading}><View><Text style={[styles.plannerEyebrow, { color: colors.primary }]}>AGENDA DA FAMÍLIA</Text><Text style={[styles.plannerTitle, { color: colors.foreground }]}>Planner de hoje</Text></View><View style={[styles.plannerIcon, { backgroundColor: colors.secondary }]}><Text>🗓️</Text></View></View>
        <View style={[styles.plannerBar, { backgroundColor: colors.info }]}><Text style={[styles.plannerBarTitle, { color: colors.primaryForeground }]}>Todas as crianças em um só lugar</Text><Text style={[styles.plannerBarAction, { color: colors.primaryForeground }]}>Abrir agenda  ↗</Text></View>
        {data.today.length ? <View style={styles.plannerItems}>{data.today.slice(0, 3).map(item => {
          const child = data.children.find(candidate => candidate.id === (item as typeof item & { childId?: number }).childId);
          return <View key={item.id} style={styles.plannerItem}><Text style={[styles.plannerTime, { color: colors.primary }]}>{item.time}</Text><View style={[styles.plannerDot, { backgroundColor: colors.accent }]} /><View style={styles.rowCopy}><Text numberOfLines={1} style={[styles.rowTitle, { color: colors.foreground }]}>{item.title}</Text><Text numberOfLines={1} style={[styles.rowMeta, { color: colors.mutedForeground }]}>{child?.preferredName || child?.name || 'Criança'}{item.place ? ` · ${item.place}` : ''}</Text></View></View>;
        })}</View> : <Text style={[styles.plannerEmpty, { color: colors.mutedForeground }]}>A agenda está livre hoje. Toque para planejar com todas as crianças.</Text>}
        <View style={[styles.plannerFooter, { borderTopColor: colors.border }]}><Text numberOfLines={1} style={[styles.plannerChildren, { color: colors.mutedForeground }]}>{data.children.map(child => child.preferredName || child.name).join('  ·  ')}</Text><Text style={[styles.plannerMore, { color: colors.primary }]}>{data.today.length} {data.today.length === 1 ? 'momento' : 'momentos'}</Text></View>
      </GlassCard>
    </PressableScale></FadeIn>
    <FadeIn delay={220}><View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: colors.foreground }]}>Atenção de hoje</Text><Pill color={colors.secondary}>{data.today.length} momentos</Pill></View>
      {data.today.length ? <GlassCard>{data.today.slice(0, 5).map((item, index) => <React.Fragment key={item.id}>
        {index > 0 ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
        <View style={styles.row}><RowIcon emoji={routineEmoji[item.category] || '🗓️'} color={item.status === 'done' ? colors.accent : colors.secondary} /><View style={styles.rowCopy}><Text style={[styles.rowTitle, { color: colors.foreground }, item.status === 'done' && styles.done]}>{item.title}</Text><Text style={[styles.rowMeta, { color: colors.mutedForeground }]}>{item.place || item.description || 'Sem detalhes'}</Text></View><Text style={[styles.time, { color: colors.primary }]}>{item.time}</Text></View>
      </React.Fragment>)}</GlassCard> : <EmptyState title="Dia livre por enquanto" detail="Nenhuma tarefa ou compromisso foi planejado para hoje." />}
    </FadeIn>
    <FadeIn delay={290}><View style={styles.sectionHeading}><Text style={[styles.sectionTitle, { color: colors.foreground }]}>Seu círculo</Text><Text style={[styles.link, { color: colors.primary }]} onPress={() => router.push('/(tabs)/children')}>Ver todos</Text></View>
      {data.children.length ? <PressableScale onPress={() => router.push('/(tabs)/children')}><GlassCard style={styles.circleCard}><View style={[styles.avatar, { backgroundColor: colors.accent }]}><Text style={styles.avatarEmoji}>👧</Text></View><View style={styles.rowCopy}><Text style={[styles.rowTitle, { color: colors.foreground }]}>{data.children.slice(0, 3).map(child => child.preferredName || child.name).join(', ')}</Text><Text style={[styles.rowMeta, { color: colors.mutedForeground }]}>{data.children.length} perfis de cuidado</Text></View><Text style={[styles.chevron, { color: colors.mutedForeground }]}>›</Text></GlassCard></PressableScale> : <EmptyState title="Comece pelo essencial" detail="Cadastre a primeira criança para organizar contatos, cuidados e rotina." />}
    </FadeIn>
  </Screen>;
}

function QuickActions({ open, onToggle, onNavigate }: { open: boolean; onToggle: () => void; onNavigate: (path: string) => void }) {
  const colors = useColors();
  const actions = [
    { label: 'Nova tarefa', icon: 'check-square', path: '/(tabs)/routine' },
    { label: 'Abrir planner', icon: 'calendar', path: '/(tabs)/routine' },
    { label: 'Gerar link', icon: 'link', path: '/(tabs)/people' },
    { label: 'Adicionar criança', icon: 'user-plus', path: '/(tabs)/children' },
    { label: 'Ver notificações', icon: 'bell', path: '/notifications' },
  ] as const;
  const reveal = useRef(new Animated.Value(0)).current;
  const itemReveals = useRef(actions.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const nativeDriver = Platform.OS !== 'web';
    Animated.timing(reveal, { toValue: open ? 1 : 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }).start();
    const animations = itemReveals.map(value => Animated.timing(value, { toValue: open ? 1 : 0, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }));
    (open ? Animated.stagger(32, animations) : Animated.parallel(animations)).start();
  }, [open, reveal, itemReveals]);
  const panelStyle = { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }, { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] };
  const logoStyle = { transform: [{ rotate: reveal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '12deg'] }) }, { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] };
  return <View pointerEvents="box-none" style={styles.quickOverlay}><Animated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.quickPanel, { backgroundColor: colors.card, borderColor: colors.border }, panelStyle]}><Text style={[styles.quickLabel, { color: colors.mutedForeground }]}>AÇÕES RÁPIDAS</Text>{actions.map((action, index) => <Animated.View key={action.label} style={{ opacity: itemReveals[index], transform: [{ translateX: itemReveals[index].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }, { scale: itemReveals[index].interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}><Pressable accessibilityRole="button" testID={`quick-action-${action.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`} onPress={() => onNavigate(action.path)} style={({ pressed }) => [styles.quickAction, { backgroundColor: pressed ? colors.accent : colors.card }]}><View style={[styles.quickIcon, { backgroundColor: colors.secondary }]}><Feather name={action.icon} size={16} color={colors.foreground} /></View><Text style={[styles.quickText, { color: colors.foreground }]}>{action.label}</Text><Feather name="arrow-up-right" size={15} color={colors.mutedForeground} /></Pressable></Animated.View>)}</Animated.View><Pressable accessibilityRole="button" accessibilityLabel={open ? 'Fechar ações rápidas' : 'Abrir ações rápidas'} testID="button-quick-actions" onPress={onToggle} style={({ pressed }) => [styles.quickButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}><Animated.View style={[styles.quickLogo, logoStyle]}><View style={styles.quickCircle} /><View style={[styles.quickCircle, styles.quickCircleRight]} /></Animated.View></Pressable></View>;
}

function FamilyAvatar({ name, photoUrl, background, featured = false }: { name: string; photoUrl?: string | null; background: string; featured?: boolean }) {
  const colors = useColors();
  return <View style={[styles.familyAvatar, featured && styles.familyAvatarFeatured, { backgroundColor: background, borderColor: colors.background }]}>{photoUrl ? <Image source={objectSource(photoUrl)} style={styles.familyAvatarImage} /> : <Text style={[styles.familyAvatarInitial, { color: colors.foreground }]}>{name.slice(0, 1).toUpperCase()}</Text>}</View>;
}

const styles = StyleSheet.create({
  familyTopRow: { width: '100%', marginBottom: 17 },
  familySummary: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  familyAvatars: { flexDirection: 'row', alignItems: 'center', paddingLeft: 2 },
  familyCopy: { marginLeft: 12 },
  familyLabel: { fontSize: 13, fontWeight: '900' },
  familyMeta: { marginTop: 3, fontSize: 11 },
  familyAvatar: { width: 39, height: 39, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginLeft: -9, overflow: 'hidden' },
  familyAvatarFeatured: { width: 48, height: 48, borderRadius: 24, marginLeft: 0 },
  familyAvatarImage: { width: '100%', height: '100%' },
  familyAvatarInitial: { fontSize: 14, fontWeight: '900' },
  moreAvatar: { width: 39, height: 39, borderRadius: 20, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginLeft: -9 },
  moreAvatarText: { fontSize: 11, fontWeight: '900' },
  hero: { overflow: 'hidden', padding: 20, minHeight: 220 },
  heroOrb: { position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 24, borderColor: 'rgba(255,255,255,.14)', right: -58, top: -58 },
  heroTitle: { marginTop: 18, maxWidth: 570, fontSize: 27, lineHeight: 32, fontWeight: '800', letterSpacing: -0.7 },
  heroText: { marginTop: 12, maxWidth: 560, fontSize: 14, lineHeight: 21, opacity: 0.82 },
  metrics: { flexDirection: 'row', gap: 10, marginTop: 14 },
  plannerCard: { marginTop: 16, padding: 16 },
  plannerHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  plannerEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  plannerTitle: { marginTop: 5, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  plannerIcon: { width: 37, height: 37, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  plannerBar: { marginTop: 14, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  plannerBarTitle: { flex: 1, fontSize: 12, fontWeight: '800' },
  plannerBarAction: { fontSize: 10, fontWeight: '800' },
  plannerItems: { marginTop: 9 },
  plannerItem: { minHeight: 43, flexDirection: 'row', alignItems: 'center' },
  plannerTime: { width: 42, fontSize: 11, fontWeight: '800' },
  plannerDot: { width: 8, height: 8, borderRadius: 4, marginRight: 9 },
  plannerEmpty: { marginTop: 13, fontSize: 12, lineHeight: 18 },
  plannerFooter: { marginTop: 9, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  plannerChildren: { flex: 1, fontSize: 10 },
  plannerMore: { fontSize: 10, fontWeight: '800' },
  quickOverlay: { position: 'absolute', right: 18, bottom: 92, alignItems: 'flex-end' },
  quickPanel: { width: 252, padding: 10, borderWidth: 1, borderRadius: 20, marginBottom: 10, shadowColor: '#142D42', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.14, shadowRadius: 20, elevation: 8 },
  quickLabel: { marginHorizontal: 8, marginBottom: 5, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  quickAction: { minHeight: 44, borderRadius: 13, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 9 },
  quickIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  quickText: { flex: 1, fontSize: 13, fontWeight: '800' },
  quickButton: { width: 58, height: 58, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, shadowColor: '#142D42', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.2, shadowRadius: 12, elevation: 7 },
  quickLogo: { width: 27, height: 24, flexDirection: 'row', alignItems: 'center' },
  quickCircle: { width: 17, height: 17, borderRadius: 9, borderWidth: 2, borderColor: '#FFFFFF' },
  quickCircleRight: { marginLeft: -7 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 28, marginBottom: 10 },
  sectionTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  link: { fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  rowCopy: { flex: 1, marginLeft: 12 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowMeta: { marginTop: 4, fontSize: 12 },
  time: { fontSize: 12, fontWeight: '800' },
  divider: { height: 1, marginVertical: 12 },
  done: { textDecorationLine: 'line-through', opacity: 0.55 },
  circleCard: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 46, height: 46, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 23 },
  chevron: { fontSize: 28, fontWeight: '300' },
});