import React, { useState } from 'react';
import { Alert, Image, Linking, Share as NativeShare, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetCurrentUserQueryKey,
  getListNotificationsQueryKey,
  useListChildren,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useUpdateProfilePhoto,
} from '@workspace/api-client-react';
import { Feather, FontAwesome } from '@expo/vector-icons';
import { BrandHeader, FadeIn, GlassCard, Pill, PressableScale, RowIcon, Screen } from '@/components/MobileUI';
import { EmptyState, ErrorState, Field, FormModal, IconAction, InlineNotice, LoadingState, PrimaryButton, SectionHeader } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { useSession } from '@/lib/session';
import { objectSource, pickImage, uploadPickedFile } from '@/lib/uploads';

export default function MenuScreen() {
  const colors = useColors();
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const notificationsQuery = useListNotifications({ query: { queryKey: getListNotificationsQueryKey(), refetchInterval: 30_000 } });
  const childrenQuery = useListChildren();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const updatePhoto = useUpdateProfilePhoto();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyForm, setNotifyForm] = useState({ name: '', phone: '', message: 'Olá! Uma atualização importante do ELO Criança foi registrada.' });
  const [uploadProgress, setUploadProgress] = useState(0);
  const showSubscriptionMessage = () => Alert.alert(
    'Plano ELO Família Free',
    'Você está usando o plano gratuito do ELO Criança, com os recursos essenciais para organizar o cuidado.',
    [{ text: 'Entendi' }],
  );

  const changePhoto = async () => {
    try {
      setError('');
      const file = await pickImage();
      if (!file) return;
      const objectPath = await uploadPickedFile(file, setUploadProgress);
      const user = await updatePhoto.mutateAsync({ data: { objectPath } });
      session.setUser(user);
      void client.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
      setNotice('Sua foto foi atualizada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a foto.');
    } finally {
      setUploadProgress(0);
    }
  };

  const logout = () => Alert.alert('Sair do ELO?', 'Sua sessão será encerrada neste aparelho.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Sair', style: 'destructive', onPress: () => void session.logout().then(() => {
      client.clear();
      router.replace('/login' as never);
    }) },
  ]);

  const notifyPerson = async () => {
    const phone = notifyForm.phone.replace(/[^\d+]/g, '');
    if (notifyForm.name.trim().length < 2 || phone.length < 8 || notifyForm.message.trim().length < 2) {
      setError('Preencha nome, celular e mensagem para continuar.');
      return;
    }
    const smsUrl = `sms:${phone}?body=${encodeURIComponent(notifyForm.message.trim())}`;
    try {
      if (await Linking.canOpenURL(smsUrl)) {
        await Linking.openURL(smsUrl);
        setNotifyOpen(false);
        setNotice(`Mensagem preparada para ${notifyForm.name.trim()}.`);
      } else {
        await NativeShare.share({ title: `Aviso para ${notifyForm.name.trim()}`, message: `${notifyForm.message.trim()}\n\nELO Criança` });
      }
    } catch {
      setError('Não foi possível abrir o aplicativo de mensagens neste aparelho.');
    }
  };

  const notifications = notificationsQuery.data ?? [];
  const unread = notifications.filter(item => !item.read).length;

  return <Screen>
    <FadeIn><BrandHeader eyebrow="CONTA E AVISOS" title="Menu" subtitle="Seu perfil, documentos e notificações em um só lugar." /></FadeIn>
    <InlineNotice message={notice} /><InlineNotice message={error} error />
    <SectionHeader title="Meu perfil" />
    <GlassCard style={styles.profile}>
      <View>
        {session.user?.photoUrl ? <Image source={objectSource(session.user.photoUrl)} style={styles.avatar} /> : <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.accent }]}><Text style={styles.avatarText}>{session.user?.name.slice(0, 1).toUpperCase() || 'E'}</Text></View>}
        <View style={[styles.camera, { backgroundColor: colors.primary }]}><Feather name="camera" size={14} color={colors.primaryForeground} /></View>
      </View>
      <View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>{session.user?.name}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{session.user?.email}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{session.user?.phone}</Text></View>
      <IconAction icon="camera" label="Alterar minha foto" onPress={() => void changePhoto()} />
    </GlassCard>
    {uploadProgress > 0 ? <Text style={[styles.progressText, { color: colors.primary }]}>Enviando foto: {Math.round(uploadProgress * 100)}%</Text> : null}
    <SectionHeader title="Atalhos da família" />
    <View style={styles.menuGrid}>
      <MenuShortcut emoji="📄" title="Documentos" detail="Arquivos das crianças" onPress={() => router.push('/(tabs)/children')} />
      <MenuShortcut emoji="⏰" title="Lembretes" detail="Avisos e cuidados" onPress={() => router.push('/(tabs)/routine')} />
      <MenuShortcut emoji="✦" title="Assinatura" detail="Plano Free" onPress={() => showSubscriptionMessage()} />
      <MenuShortcut emoji="👨‍👩‍👧" title="Família" detail="Pessoas e acessos" onPress={() => router.push('/(tabs)/people')} />
      <MenuShortcut emoji="🛒" title="Lista de compras" detail="Organize o essencial" onPress={() => router.push('/shopping-list' as never)} />
    </View>
    <SectionHeader title="Notificar alguém" />
    <GlassCard style={styles.notifyCard}><RowIcon emoji="💬" color={colors.secondary} /><View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>Enviar aviso por celular</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>Abra o SMS com a mensagem pronta</Text></View><PrimaryButton title="Notificar" icon="send" onPress={() => { setError(''); setNotifyOpen(true); }} /></GlassCard>
    <SectionHeader title="Conecte sua agenda" />
    <GlassCard style={styles.calendarCard}>
      <Text style={[styles.calendarIntro, { color: colors.mutedForeground }]}>Traga os compromissos da família para o planner do ELO.</Text>
      <View style={styles.calendarOptions}>
         <CalendarShortcut icon={<FontAwesome name="google" size={19} color="#4285F4" />} title="Google Agenda" detail="Conexão OAuth" onPress={() => Alert.alert('Google Agenda', 'A conexão ainda não foi autorizada. Autorize o Google Calendar para sincronizar seus compromissos com o ELO.')} />
         <CalendarShortcut icon={<FontAwesome name="windows" size={19} color="#00A4EF" />} title="Outlook" detail="Conexão OAuth" onPress={() => Alert.alert('Outlook', 'A conexão ainda não foi autorizada. Autorize o Microsoft Outlook para sincronizar seus compromissos com o ELO.')} />
         <CalendarShortcut icon={<FontAwesome name="apple" size={21} color="#111827" />} title="Agenda do iPhone" detail="Sincronização compatível" onPress={() => Alert.alert('Agenda do iPhone', 'A sincronização da Agenda do iPhone será feita por um calendário compatível quando essa opção estiver conectada.')} />
      </View>
    </GlassCard>
    <SectionHeader title="Assinatura" />
    <GlassCard style={[styles.subscription, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <View style={styles.subscriptionTop}><View style={styles.subscriptionIcon}><Text style={styles.subscriptionEmoji}>✦</Text></View><Pill color={colors.secondary}>Plano Free</Pill></View>
      <Text style={[styles.subscriptionTitle, { color: colors.primaryForeground }]}>Tudo da família em um só lugar</Text>
      <View style={styles.priceRow}><Text style={[styles.price, { color: colors.primaryForeground }]}>FREE</Text><Text style={[styles.perMonth, { color: colors.primaryForeground }]}> · sem cobrança</Text></View>
      <View style={styles.benefits}><Text style={[styles.benefit, { color: colors.primaryForeground }]}>✓ Perfis e rotina de todas as crianças</Text><Text style={[styles.benefit, { color: colors.primaryForeground }]}>✓ Compartilhamentos e documentos privados</Text><Text style={[styles.benefit, { color: colors.primaryForeground }]}>✓ Alertas e histórico da família</Text></View>
      <PrimaryButton title="Continuar no plano Free" tone="secondary" icon="check" onPress={showSubscriptionMessage} />
    </GlassCard>

    <SectionHeader title={`Notificações${unread ? ` · ${unread} novas` : ''}`} action={unread ? <IconAction icon="check-circle" label="Marcar todas as notificações como lidas" onPress={() => markAllRead.mutate(undefined, { onSuccess: () => { void client.invalidateQueries({ queryKey: getListNotificationsQueryKey() }); setNotice('Todas as notificações foram marcadas como lidas.'); } })} /> : null} />
    {notificationsQuery.isLoading ? <LoadingState /> : notificationsQuery.isError ? <ErrorState onRetry={() => void notificationsQuery.refetch()} /> : notifications.length ? notifications.map(item => <PressableScale key={item.id} onPress={() => {
      if (item.read) return;
      markRead.mutate({ notificationId: item.id }, { onSuccess: () => void client.invalidateQueries({ queryKey: getListNotificationsQueryKey() }) });
    }}>
      <GlassCard style={[styles.notification, !item.read && { borderColor: colors.primary }]}>
        <RowIcon emoji={item.type === 'incident' ? '⚠️' : item.type === 'share' ? '🔗' : '🔔'} color={!item.read ? colors.secondary : colors.muted} />
        <View style={styles.copy}><View style={styles.notificationTitle}><Text style={[styles.name, { color: colors.foreground }]}>{item.title}</Text>{!item.read ? <Pill color={colors.accent}>nova</Pill> : null}</View><Text style={[styles.message, { color: colors.mutedForeground }]}>{item.message}</Text><Text style={[styles.date, { color: colors.mutedForeground }]}>{new Date(item.createdAt).toLocaleString('pt-BR')}</Text></View>
      </GlassCard>
    </PressableScale>) : <EmptyState title="Tudo tranquilo por aqui" detail="Confirmações, acessos e ocorrências aparecerão nesta área." />}

    <SectionHeader title="Documentos por criança" />
    {childrenQuery.data?.length ? childrenQuery.data.map(child => <PressableScale key={child.id} onPress={() => router.push(`/child/${child.id}` as never)}>
      <GlassCard style={styles.item}><RowIcon emoji="📄" color={colors.secondary} /><View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>{child.preferredName || child.name}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>Abrir documentos e informações privadas</Text></View><Text style={[styles.chevron, { color: colors.mutedForeground }]}>›</Text></GlassCard>
    </PressableScale>) : null}

    <GlassCard style={styles.beta}><Pill color={colors.secondary}>beta</Pill><Text style={[styles.betaText, { color: colors.foreground }]}>Você foi escolhido para testar o beta do ELO.</Text></GlassCard>
    <View style={styles.logout}><PrimaryButton title="Sair da conta" tone="ghost" icon="log-out" onPress={logout} /></View>
    <FormModal visible={notifyOpen} title="Notificar alguém" subtitle="O ELO abrirá o SMS do seu celular com o aviso preenchido." onClose={() => setNotifyOpen(false)}>
      <Field label="Nome da pessoa" value={notifyForm.name} onChangeText={name => setNotifyForm({ ...notifyForm, name })} placeholder="Ex.: Maria, escola..." />
      <Field label="Celular" value={notifyForm.phone} onChangeText={phone => setNotifyForm({ ...notifyForm, phone })} placeholder="+55 11 99999-9999" keyboardType="phone-pad" />
      <Field label="Mensagem" value={notifyForm.message} onChangeText={message => setNotifyForm({ ...notifyForm, message })} multiline />
      <PrimaryButton title="Abrir SMS para enviar" icon="send" onPress={() => void notifyPerson()} />
    </FormModal>
  </Screen>;
}

function MenuShortcut({ emoji, title, detail, onPress }: { emoji: string; title: string; detail: string; onPress: () => void }) {
  const colors = useColors();
  return <PressableScale onPress={onPress}><GlassCard style={styles.shortcut}><RowIcon emoji={emoji} color={colors.secondary} /><View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>{title}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{detail}</Text></View><Text style={[styles.chevron, { color: colors.mutedForeground }]}>›</Text></GlassCard></PressableScale>;
}

function CalendarShortcut({ icon, title, detail, onPress }: { icon: React.ReactNode; title: string; detail: string; onPress: () => void }) {
  const colors = useColors();
  return <PressableScale onPress={onPress}><View style={[styles.calendarOption, { borderColor: colors.border, backgroundColor: colors.background }]}><View style={styles.calendarIcon}>{icon}</View><View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>{title}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{detail}</Text></View><Text style={[styles.calendarChevron, { color: colors.primary }]}>›</Text></View></PressableScale>;
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  notifyCard: { flexDirection: 'row', alignItems: 'center', marginBottom: 18, padding: 12 },
  shortcut: { width: '100%', minHeight: 68, flexDirection: 'row', alignItems: 'center', padding: 11 },
  calendarCard: { marginBottom: 18 },
  calendarIntro: { fontSize: 12, lineHeight: 18 },
  calendarOptions: { marginTop: 12, gap: 8 },
  calendarOption: { minHeight: 55, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: 11 },
  calendarIcon: { width: 30, fontSize: 20, textAlign: 'center' },
  calendarChevron: { fontSize: 25, fontWeight: '300' },
  avatar: { width: 62, height: 62, borderRadius: 21 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 25, fontWeight: '800' },
  camera: { position: 'absolute', right: -4, bottom: -4, width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, marginLeft: 12 },
  name: { fontSize: 14, fontWeight: '800' },
  detail: { marginTop: 3, fontSize: 11 },
  progressText: { marginTop: 8, fontSize: 12, fontWeight: '700' },
  subscription: { padding: 16, marginBottom: 4 },
  subscriptionTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subscriptionIcon: { width: 31, height: 31, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  subscriptionEmoji: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  subscriptionTitle: { marginTop: 14, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  price: { fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },
  perMonth: { fontSize: 13, fontWeight: '700', opacity: 0.8 },
  benefits: { marginVertical: 15, gap: 6 },
  benefit: { fontSize: 12, fontWeight: '600', opacity: 0.9 },
  notification: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8, padding: 13 },
  notificationTitle: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  message: { marginTop: 5, fontSize: 12, lineHeight: 17 },
  date: { marginTop: 6, fontSize: 9 },
  item: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  chevron: { fontSize: 28, fontWeight: '300' },
  beta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24 },
  betaText: { flex: 1, fontSize: 13, fontWeight: '700' },
  logout: { marginTop: 18 },
});