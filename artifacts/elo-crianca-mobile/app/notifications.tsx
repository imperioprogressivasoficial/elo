import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getListFamilyRemindersQueryKey,
  getListNotificationsQueryKey,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { BrandHeader, FadeIn, GlassCard, Pill, PressableScale, RowIcon, Screen } from '@/components/MobileUI';
import { ErrorState, InlineNotice, LoadingState, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { AlarmPermissionState, getAlarmPermission, openNotificationSettings, requestAlarmPermission } from '@/lib/reminderNotifications';

export default function NotificationsScreen() {
  const colors = useColors();
  const router = useRouter();
  const client = useQueryClient();
  const query = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), refetchInterval: 30_000 } });
  const mark = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const [alarmPermission, setAlarmPermission] = useState<AlarmPermissionState | null>(null);
  const notifications = query.data ?? [];
  const unread = notifications.filter(item => !item.read).length;

  useEffect(() => {
    void getAlarmPermission().then(setAlarmPermission);
  }, []);

  const enableAlarms = async () => {
    const next = await requestAlarmPermission();
    setAlarmPermission(next);
    if (next.granted) {
      await client.invalidateQueries({ queryKey: getListFamilyRemindersQueryKey() });
    }
  };

  return <Screen>
    <View style={styles.backRow}><Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar"><Feather name="arrow-left" size={21} color={colors.foreground} /></Pressable><Text style={[styles.backText, { color: colors.mutedForeground }]}>Voltar</Text></View>
    <FadeIn><BrandHeader eyebrow="CENTRAL DE AVISOS" title="Notificações" subtitle="Tudo que merece sua atenção, em um só lugar." /></FadeIn>
    <GlassCard style={[styles.alarmCard, { borderColor: colors.primary, backgroundColor: colors.accent }]}>
      <View style={[styles.summaryIcon, { backgroundColor: colors.primary }]}><Feather name="clock" size={18} color={colors.primaryForeground} /></View>
      <View style={styles.summaryCopy}>
        <Text style={[styles.summaryTitle, { color: colors.foreground }]}>Alarmes de cuidado</Text>
        <Text style={[styles.summaryText, { color: colors.mutedForeground }]}>
          {alarmPermission?.granted
            ? 'Ativos neste aparelho para os membros autenticados do círculo.'
            : Platform.OS === 'web'
              ? 'Alarmes locais ficam disponíveis no aplicativo mobile.'
              : alarmPermission?.status === 'denied' && !alarmPermission.canAskAgain
                ? 'Os alarmes estão bloqueados pelo sistema. Abra os ajustes para permitir.'
                : 'Ative para receber lembretes com data, horário e repetição.'}
        </Text>
        {!alarmPermission?.granted && Platform.OS !== 'web' ? <PrimaryButton
          title={alarmPermission?.status === 'denied' && !alarmPermission.canAskAgain ? 'Abrir ajustes' : 'Ativar alarmes'}
          tone="ghost"
          onPress={() => void (alarmPermission?.status === 'denied' && !alarmPermission.canAskAgain ? openNotificationSettings() : enableAlarms())}
        /> : null}
      </View>
    </GlassCard>
    <InlineNotice message={markAll.isSuccess ? 'Todas as notificações foram marcadas como lidas.' : ''} />
    <GlassCard style={[styles.summary, { backgroundColor: colors.accent, borderColor: colors.border }]}>
      <View style={[styles.summaryIcon, { backgroundColor: colors.primary }]}><Feather name="bell" size={18} color={colors.primaryForeground} /></View>
      <View style={styles.summaryCopy}><Text style={[styles.summaryTitle, { color: colors.foreground }]}>{unread ? `${unread} ${unread === 1 ? 'aviso novo' : 'avisos novos'}` : 'Tudo em dia'}</Text><Text style={[styles.summaryText, { color: colors.mutedForeground }]}>{unread ? 'Toque em um aviso para marcar como lido.' : 'Quando algo importante acontecer, aparecerá aqui.'}</Text></View>
      {unread > 0 ? <PrimaryButton title="Marcar todas" tone="ghost" loading={markAll.isPending} onPress={() => markAll.mutate(undefined, { onSuccess: () => void client.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) })} /> : null}
    </GlassCard>
    {query.isLoading ? <LoadingState label="Buscando avisos..." /> : query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : notifications.length ? <FadeIn delay={120}>{notifications.map(item => <PressableScale key={item.id} onPress={() => { if (!item.read) mark.mutate({ notificationId: item.id }, { onSuccess: () => void client.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) }); }}>
      <GlassCard style={[styles.notification, !item.read && { borderColor: colors.primary, borderWidth: 1.5 }]}>
        <RowIcon emoji={item.type === 'incident' ? '⚠️' : item.type === 'share' ? '🔗' : '🔔'} color={!item.read ? colors.secondary : colors.muted} />
        <View style={styles.copy}><View style={styles.titleRow}><Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text>{!item.read ? <Pill color={colors.accent}>nova</Pill> : null}</View><Text style={[styles.message, { color: colors.mutedForeground }]}>{item.message}</Text><Text style={[styles.date, { color: colors.mutedForeground }]}>{new Date(item.createdAt).toLocaleString('pt-BR')}</Text></View>
      </GlassCard>
    </PressableScale>)}</FadeIn> : <GlassCard><Text style={[styles.emptyTitle, { color: colors.foreground }]}>Tudo tranquilo por aqui</Text><Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Alarmes, confirmações, acessos e ocorrências aparecerão nesta central.</Text></GlassCard>}
  </Screen>;
}

const styles = StyleSheet.create({
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  backText: { fontSize: 13, fontWeight: '700' },
  summary: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  alarmCard: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 18 },
  summaryIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  summaryCopy: { flex: 1, marginLeft: 11 },
  summaryTitle: { fontSize: 15, fontWeight: '800' },
  summaryText: { marginTop: 3, fontSize: 11, lineHeight: 16 },
  notification: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8, padding: 13 },
  copy: { flex: 1, marginLeft: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { flex: 1, fontSize: 14, fontWeight: '800' },
  message: { marginTop: 5, fontSize: 12, lineHeight: 17 },
  date: { marginTop: 6, fontSize: 9 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptyText: { marginTop: 6, fontSize: 13, lineHeight: 19 },
});