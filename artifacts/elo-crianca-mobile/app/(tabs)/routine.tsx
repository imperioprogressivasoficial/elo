import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQueryClient, useQueries } from '@tanstack/react-query';
import {
  getGetDashboardQueryKey,
  getListChildrenQueryKey,
  getListRoutinesQueryKey,
  getListFamilyMembersQueryKey,
  listRoutines,
  useCreateRoutine,
  useDeleteRoutine,
  useListChildren,
  useListFamilyMembers,
  useUpdateRoutine,
  type Child,
  type Routine,
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { BrandHeader, FadeIn, GlassCard, Pill, RowIcon, Screen } from '@/components/MobileUI';
import { EmptyState, ErrorState, Field, FormModal, IconAction, InlineNotice, LoadingState, PrimaryButton, SectionHeader } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';

const localDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const today = localDateKey();
const initialForm = { title: '', description: '', date: today, time: '08:00', category: 'rotina', place: '', responsibleUserId: '' };
const routineEmoji: Record<string, string> = { school: '🎒', care: '💊', exit: '🚪', activity: '⚽', routine: '🗓️', tarefa: '✅' };

type AgendaItem = Routine & { childName: string; childId: number };

export default function RoutineScreen() {
  const colors = useColors();
  const client = useQueryClient();
  const childrenQuery = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const membersQuery = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const children = childrenQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const routinesQueries = useQueries({
    queries: children.map(child => ({
      queryKey: getListRoutinesQueryKey(child.id),
      queryFn: () => listRoutines(child.id),
      enabled: child.id > 0,
    })),
  });
  const create = useCreateRoutine();
  const update = useUpdateRoutine();
  const remove = useDeleteRoutine();
  const [openPlanner, setOpenPlanner] = useState(false);
  const [openChildPicker, setOpenChildPicker] = useState(false);
  const [openForm, setOpenForm] = useState(false);
  const [targetChildId, setTargetChildId] = useState(0);
  const [form, setForm] = useState(initialForm);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const agenda = useMemo<AgendaItem[]>(() => routinesQueries.flatMap((result, index) => {
    const child = children[index];
    return (result.data ?? []).map(item => ({ ...item, childName: child?.preferredName || child?.name || 'Criança', childId: child?.id || 0 }));
  }).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)), [children, routinesQueries]);
  const loadingAgenda = routinesQueries.some(result => result.isLoading);
  const agendaToday = agenda.filter(item => item.date === today);
  const previewItems = (agendaToday.length ? agendaToday : agenda).slice(0, 4);

  const refresh = () => {
    children.forEach(child => void client.invalidateQueries({ queryKey: getListRoutinesQueryKey(child.id) }));
    void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  };
  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message : 'Não foi possível concluir.');
  const done = (message: string) => { setNotice(message); setError(''); refresh(); };
  const openNewItem = (childId = targetChildId || children[0]?.id || 0) => {
    setTargetChildId(childId);
    setOpenChildPicker(true);
  };
  const toggleDone = (item: AgendaItem) => update.mutate({ routineId: item.id, data: { status: item.status === 'done' ? 'pending' : 'done' } }, {
    onSuccess: () => done(item.status === 'done' ? 'Item reaberto.' : 'Item concluído.'),
    onError: fail,
  });

  if (childrenQuery.isLoading) return <Screen><LoadingState label="Montando seu planner..." /></Screen>;
  if (childrenQuery.isError) return <Screen><ErrorState onRetry={() => void childrenQuery.refetch()} /></Screen>;

  return <Screen>
    <FadeIn><BrandHeader eyebrow="PLANNER DA FAMÍLIA" title="Rotina" subtitle="Todas as crianças, compromissos e cuidados em uma agenda só." /></FadeIn>
    <InlineNotice message={notice} /><InlineNotice message={error} error />
    {children.length ? <>
      <FadeIn delay={80}><PressableScalePlanner onPress={() => setOpenPlanner(true)}>
        <GlassCard style={styles.plannerCard}>
          <View style={styles.plannerTop}><View><Text style={[styles.plannerEyebrow, { color: colors.primary }]}>AGENDA FAMILIAR</Text><Text style={[styles.plannerTitle, { color: colors.foreground }]}>Hoje, {new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}</Text></View><View style={[styles.expandButton, { backgroundColor: colors.secondary }]}><Feather name="maximize-2" size={17} color={colors.foreground} /></View></View>
          <View style={[styles.blueBar, { backgroundColor: colors.info }]}><View style={styles.blueBarCopy}><Text style={[styles.blueBarTitle, { color: colors.primaryForeground }]}>Planner completo</Text><Text style={[styles.blueBarText, { color: colors.primaryForeground }]}>Toque para abrir todos os horários e crianças</Text></View><Feather name="arrow-up-right" size={20} color={colors.primaryForeground} /></View>
          {loadingAgenda ? <LoadingState label="Buscando eventos..." /> : previewItems.length ? <View style={styles.previewList}>{previewItems.map(item => <AgendaRow key={`${item.childId}-${item.id}`} item={item} compact onToggle={() => toggleDone(item)} />)}</View> : <Text style={[styles.emptyPlanner, { color: colors.mutedForeground }]}>Nenhum compromisso planejado. Sua agenda está livre.</Text>}
          <View style={styles.plannerFooter}><Text style={[styles.footerText, { color: colors.mutedForeground }]}>{children.length} {children.length === 1 ? 'criança' : 'crianças'} no planner</Text><Text style={[styles.openText, { color: colors.primary }]}>Abrir agenda completa</Text></View>
        </GlassCard>
      </PressableScalePlanner></FadeIn>
      <View style={styles.actionRow}><Text style={[styles.sectionTitle, { color: colors.foreground }]}>Atalhos</Text><PrimaryButton title="Nova tarefa" icon="plus" onPress={() => openNewItem()} /></View>
      <View style={styles.childrenStrip}>{children.map(child => <Pressable key={child.id} onPress={() => openNewItem(child.id)} style={[styles.childCard, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={[styles.childDot, { backgroundColor: child.accent || colors.accent }]}><Text>🧒</Text></View><View style={styles.childCopy}><Text style={[styles.childName, { color: colors.foreground }]}>{child.preferredName || child.name}</Text><Text style={[styles.childMeta, { color: colors.mutedForeground }]}>{agenda.filter(item => item.childId === child.id && item.date === today).length} hoje</Text></View><Feather name="plus-circle" size={17} color={colors.primary} /></Pressable>)}</View>
      <SectionHeader title="Próximos compromissos" action={<Text onPress={() => setOpenPlanner(true)} style={[styles.link, { color: colors.primary }]}>Ver agenda</Text>} />
      {agenda.length ? agenda.slice(0, 8).map(item => <GlassCard key={`next-${item.childId}-${item.id}`} style={styles.nextItem}><AgendaRow item={item} onToggle={() => toggleDone(item)} /><IconAction icon="trash-2" label={`Remover ${item.title}`} danger onPress={() => remove.mutate({ routineId: item.id }, { onSuccess: () => done('Item removido.'), onError: fail })} /></GlassCard>) : <EmptyState title="Planner vazio" detail="Adicione a primeira tarefa, atividade ou consulta da família." action={<PrimaryButton title="Criar primeiro item" onPress={() => openNewItem()} />} />}
    </> : <EmptyState title="Cadastre uma criança primeiro" detail="A agenda familiar fica ligada aos perfis das crianças." />}

    <PlannerModal visible={openPlanner} onClose={() => setOpenPlanner(false)} children={children} agenda={agenda} loading={loadingAgenda} onToggle={toggleDone} onAdd={() => { setOpenPlanner(false); openNewItem(); }} />
    <FormModal visible={openChildPicker} title="Para quem é a rotina?" subtitle="Escolha a criança antes de montar o compromisso." onClose={() => setOpenChildPicker(false)}>
      <Text style={[styles.pickerHint, { color: colors.mutedForeground }]}>A rotina ficará ligada ao perfil selecionado e aparecerá no planner da família.</Text>
      <View style={styles.pickerChildren}>{children.map(child => <Pressable key={child.id} onPress={() => setTargetChildId(child.id)} style={[styles.pickerChild, { backgroundColor: targetChildId === child.id ? colors.primary : colors.card, borderColor: targetChildId === child.id ? colors.primary : colors.border }]}><View style={[styles.pickerAvatar, { backgroundColor: targetChildId === child.id ? 'rgba(255,255,255,.22)' : child.accent || colors.accent }]}><Text>🧒</Text></View><View style={styles.pickerCopy}><Text style={[styles.pickerName, { color: targetChildId === child.id ? colors.primaryForeground : colors.foreground }]}>{child.preferredName || child.name}</Text><Text style={[styles.pickerMeta, { color: targetChildId === child.id ? colors.primaryForeground : colors.mutedForeground }]}>{agenda.filter(item => item.childId === child.id).length} itens no planner</Text></View><Feather name={targetChildId === child.id ? 'check-circle' : 'circle'} size={20} color={targetChildId === child.id ? colors.primaryForeground : colors.mutedForeground} /></Pressable>)}</View>
      <PrimaryButton title="Continuar para a rotina" icon="arrow-right" disabled={!targetChildId} onPress={() => { setOpenChildPicker(false); setOpenForm(true); }} />
    </FormModal>
    <FormModal visible={openForm} title="Novo item no planner" subtitle={`Para ${children.find(child => child.id === targetChildId)?.preferredName || children.find(child => child.id === targetChildId)?.name || 'a criança selecionada'}`} onClose={() => setOpenForm(false)}>
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Criança</Text>
      <View style={styles.formChildren}>{children.map(child => <Pressable key={child.id} onPress={() => setTargetChildId(child.id)} style={[styles.formChild, { backgroundColor: targetChildId === child.id ? colors.primary : colors.card, borderColor: targetChildId === child.id ? colors.primary : colors.border }]}><Text style={{ color: targetChildId === child.id ? colors.primaryForeground : colors.foreground, fontWeight: '800' }}>{child.preferredName || child.name}</Text></Pressable>)}</View>
      <InlineNotice message={error} error />
      <Field label="Título" value={form.title} onChangeText={title => setForm({ ...form, title })} />
      <Field label="Detalhes" multiline value={form.description} onChangeText={description => setForm({ ...form, description })} />
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Data</Text>
      <View style={styles.formChildren}>{[today, localDateKey(new Date(Date.now() + 86400000)), localDateKey(new Date(Date.now() + 2 * 86400000))].map((date, index) => <Pressable key={date} onPress={() => setForm({ ...form, date })} style={[styles.formChild, { backgroundColor: form.date === date ? colors.primary : colors.card, borderColor: form.date === date ? colors.primary : colors.border }]}><Text style={{ color: form.date === date ? colors.primaryForeground : colors.foreground, fontWeight: '800' }}>{index === 0 ? 'Hoje' : index === 1 ? 'Amanhã' : 'Depois'} · {date.split('-').reverse().join('/')}</Text></Pressable>)}</View>
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Horário</Text>
      <View style={styles.formChildren}>{['08:00', '10:00', '12:00', '15:00', '18:00'].map(time => <Pressable key={time} onPress={() => setForm({ ...form, time })} style={[styles.formChild, { backgroundColor: form.time === time ? colors.primary : colors.card, borderColor: form.time === time ? colors.primary : colors.border }]}><Text style={{ color: form.time === time ? colors.primaryForeground : colors.foreground, fontWeight: '800' }}>{time}</Text></Pressable>)}</View>
      <Field label="Categoria" value={form.category} onChangeText={category => setForm({ ...form, category })} />
      <Field label="Local" value={form.place} onChangeText={place => setForm({ ...form, place })} />
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Responsável</Text>
      <View style={styles.formChildren}>{members.map(member => <Pressable key={member.id} onPress={() => setForm({ ...form, responsibleUserId: String(member.id) })} style={[styles.formChild, { backgroundColor: form.responsibleUserId === String(member.id) ? colors.primary : colors.card, borderColor: form.responsibleUserId === String(member.id) ? colors.primary : colors.border }]}><Text style={{ color: form.responsibleUserId === String(member.id) ? colors.primaryForeground : colors.foreground, fontWeight: '800' }}>{member.name}</Text></Pressable>)}</View>
      <PrimaryButton title="Salvar no planner" loading={create.isPending} disabled={!targetChildId || form.title.length < 2} onPress={() => create.mutate({ childId: targetChildId, data: { ...form, responsibleUserId: form.responsibleUserId ? Number(form.responsibleUserId) : undefined } }, { onSuccess: () => { setForm(initialForm); setOpenForm(false); done('Item adicionado ao planner.'); }, onError: fail })} />
    </FormModal>
  </Screen>;
}

function PressableScalePlanner({ children, onPress }: { children: React.ReactNode; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" testID="button-open-full-planner" style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}>{children}</Pressable>;
}

function AgendaRow({ item, compact = false, onToggle }: { item: AgendaItem; compact?: boolean; onToggle: () => void }) {
  const colors = useColors();
  return <View style={[styles.agendaRow, compact && styles.compactRow]}>
    <Pressable onPress={onToggle} style={[styles.check, { borderColor: item.status === 'done' ? colors.primary : colors.border, backgroundColor: item.status === 'done' ? colors.primary : 'transparent' }]}>{item.status === 'done' ? <Feather name="check" size={13} color={colors.primaryForeground} /> : null}</Pressable>
    <View style={[styles.timeColumn, compact && styles.compactTime]}><Text style={[styles.time, { color: colors.primary }]}>{item.time}</Text><Text style={[styles.date, { color: colors.mutedForeground }]}>{item.date === today ? 'hoje' : item.date.split('-').slice(1).reverse().join('/')}</Text></View>
    <View style={styles.eventMark}><Text>{routineEmoji[item.category] || '🗓️'}</Text></View>
    <View style={styles.eventCopy}><Text numberOfLines={1} style={[styles.eventTitle, { color: colors.foreground }, item.status === 'done' && styles.completed]}>{item.title}</Text><Text numberOfLines={1} style={[styles.eventMeta, { color: colors.mutedForeground }]}>{item.childName}{item.responsibleName ? ` · ${item.responsibleName}` : ''}{item.place ? ` · ${item.place}` : ''}</Text></View>
  </View>;
}

function PlannerModal({ visible, onClose, children, agenda, loading, onToggle, onAdd }: { visible: boolean; onClose: () => void; children: Child[]; agenda: AgendaItem[]; loading: boolean; onToggle: (item: AgendaItem) => void; onAdd: () => void }) {
  const colors = useColors();
  const grouped = children.map(child => ({ child, items: agenda.filter(item => item.childId === child.id) })).filter(group => group.items.length);
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <View style={[styles.fullPlanner, { backgroundColor: colors.background }]}>
      <View style={[styles.fullHeader, { borderBottomColor: colors.border }]}><View><Text style={[styles.plannerEyebrow, { color: colors.primary }]}>AGENDA FAMILIAR</Text><Text style={[styles.fullTitle, { color: colors.foreground }]}>Planner completo</Text><Text style={[styles.fullSubtitle, { color: colors.mutedForeground }]}>{children.length} crianças · {agenda.length} compromissos</Text></View><Pressable onPress={onClose} style={[styles.close, { backgroundColor: colors.secondary }]}><Feather name="x" size={20} color={colors.foreground} /></Pressable></View>
      <ScrollView style={styles.fullContent} contentContainerStyle={styles.fullContentInner} showsVerticalScrollIndicator={false}>{loading ? <LoadingState label="Carregando agenda..." /> : grouped.length ? grouped.map(group => <View key={group.child.id} style={styles.group}><View style={styles.groupHeading}><View style={[styles.groupAvatar, { backgroundColor: group.child.accent || colors.accent }]}><Text>🧒</Text></View><View><Text style={[styles.groupName, { color: colors.foreground }]}>{group.child.preferredName || group.child.name}</Text><Text style={[styles.groupMeta, { color: colors.mutedForeground }]}>{group.items.length} {group.items.length === 1 ? 'compromisso' : 'compromissos'}</Text></View></View><GlassCard>{group.items.map(item => <View key={item.id} style={styles.fullRow}><AgendaRow item={item} onToggle={() => onToggle(item)} /></View>)}</GlassCard></View>) : <EmptyState title="Sua agenda está livre" detail="Crie uma tarefa para começar a planejar o dia da família." action={<PrimaryButton title="Adicionar compromisso" onPress={onAdd} />} />}</ScrollView>
      <View style={[styles.fullFooter, { borderTopColor: colors.border }]}><PrimaryButton title="Nova tarefa no planner" icon="plus" onPress={onAdd} /></View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  plannerCard: { padding: 16, marginBottom: 4 },
  plannerTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  plannerEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  plannerTitle: { marginTop: 5, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  expandButton: { width: 36, height: 36, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  blueBar: { minHeight: 64, borderRadius: 18, marginTop: 16, paddingHorizontal: 15, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  blueBarCopy: { flex: 1 },
  blueBarTitle: { fontSize: 15, fontWeight: '800' },
  blueBarText: { marginTop: 3, fontSize: 11, opacity: 0.82 },
  previewList: { marginTop: 13, gap: 3 },
  emptyPlanner: { marginTop: 16, fontSize: 13, lineHeight: 19 },
  plannerFooter: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DDE6EC', flexDirection: 'row', justifyContent: 'space-between' },
  footerText: { fontSize: 11 },
  openText: { fontSize: 11, fontWeight: '800' },
  actionRow: { marginTop: 25, marginBottom: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  childrenStrip: { gap: 8 },
  childCard: { borderWidth: 1, borderRadius: 17, padding: 12, flexDirection: 'row', alignItems: 'center' },
  childDot: { width: 35, height: 35, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  childCopy: { flex: 1, marginLeft: 10 },
  childName: { fontSize: 13, fontWeight: '800' },
  childMeta: { marginTop: 3, fontSize: 10 },
  link: { fontSize: 12, fontWeight: '800' },
  nextItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, padding: 12 },
  agendaRow: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 7 },
  compactRow: { minHeight: 46 },
  check: { width: 22, height: 22, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  timeColumn: { width: 48 },
  compactTime: { width: 43 },
  time: { fontSize: 11, fontWeight: '800' },
  date: { marginTop: 2, fontSize: 9 },
  eventMark: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#E3F4FB', alignItems: 'center', justifyContent: 'center' },
  eventCopy: { flex: 1, marginLeft: 3 },
  eventTitle: { fontSize: 13, fontWeight: '800' },
  eventMeta: { marginTop: 3, fontSize: 10 },
  completed: { textDecorationLine: 'line-through', opacity: 0.5 },
  fullPlanner: { flex: 1 },
  fullHeader: { minHeight: 112, paddingHorizontal: 20, paddingTop: 19, paddingBottom: 15, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center' },
  fullTitle: { marginTop: 5, fontSize: 27, fontWeight: '800', letterSpacing: -0.7 },
  fullSubtitle: { marginTop: 3, fontSize: 12 },
  close: { marginLeft: 'auto', width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fullContent: { flex: 1, paddingHorizontal: 20 },
  fullContentInner: { paddingTop: 20, paddingBottom: 20 },
  group: { marginBottom: 22 },
  groupHeading: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  groupAvatar: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  groupName: { marginLeft: 10, fontSize: 16, fontWeight: '800' },
  groupMeta: { marginLeft: 10, marginTop: 2, fontSize: 11 },
  fullRow: { paddingVertical: 2 },
  fullFooter: { padding: 20, paddingBottom: 28, borderTopWidth: 1 },
  formLabel: { marginBottom: 8, fontSize: 13, fontWeight: '800' },
  formChildren: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  formChild: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 99, borderWidth: 1 },
  pickerHint: { fontSize: 13, lineHeight: 19, marginBottom: 15 },
  pickerChildren: { gap: 8, marginBottom: 16 },
  pickerChild: { minHeight: 66, borderWidth: 1, borderRadius: 17, padding: 10, flexDirection: 'row', alignItems: 'center' },
  pickerAvatar: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pickerCopy: { flex: 1, marginLeft: 11 },
  pickerName: { fontSize: 14, fontWeight: '800' },
  pickerMeta: { marginTop: 3, fontSize: 10 },
});