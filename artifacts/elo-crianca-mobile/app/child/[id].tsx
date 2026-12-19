import React, { useMemo, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Feather } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  getGetChildQueryKey,
  getGetDashboardQueryKey,
  getListChildrenQueryKey,
  getListFamilyRemindersQueryKey,
  useCreateCare,
  useCreateChildDocument,
  useCreateContact,
  useCreateReminder,
  useCreateRoutine,
  useDeleteCare,
  useDeleteChild,
  useDeleteChildDocument,
  useDeleteContact,
  useDeleteReminder,
  useGetChild,
  useUpdateChild,
  useUpdateChildPhoto,
} from '@workspace/api-client-react';
import { Screen, GlassCard, Pill } from '@/components/MobileUI';
import { EmptyState, ErrorState, Field, FormModal, IconAction, InlineNotice, LoadingState, PrimaryButton, SectionHeader } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { getSessionToken } from '@/lib/session';
import { objectSource, objectUri, pickDocument, pickImage, uploadPickedFile } from '@/lib/uploads';

type FormKind = 'profile' | 'contact' | 'care' | 'routine' | 'reminder' | 'document' | null;

const today = () => new Date().toISOString().slice(0, 10);
const nowLocal = () => {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  return date.toISOString().slice(0, 16);
};

export default function ChildDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const childId = Number(params.id);
  const client = useQueryClient();
  const query = useGetChild(childId, { query: { enabled: Number.isFinite(childId), queryKey: getGetChildQueryKey(childId) } });
  const updateChild = useUpdateChild();
  const deleteChild = useDeleteChild();
  const updatePhoto = useUpdateChildPhoto();
  const createContact = useCreateContact();
  const deleteContact = useDeleteContact();
  const createCare = useCreateCare();
  const deleteCare = useDeleteCare();
  const createRoutine = useCreateRoutine();
  const createReminder = useCreateReminder();
  const deleteReminder = useDeleteReminder();
  const createDocument = useCreateChildDocument();
  const deleteDocument = useDeleteChildDocument();
  const [formKind, setFormKind] = useState<FormKind>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [profile, setProfile] = useState({ name: '', preferredName: '', birthDate: '', allergies: '', notes: '' });
  const [contact, setContact] = useState({ name: '', relationship: '', phone: '', notes: '' });
  const [care, setCare] = useState({ title: '', description: '', category: 'cuidado', time: '' });
  const [routine, setRoutine] = useState({ title: '', description: '', date: today(), time: '08:00', category: 'rotina', place: '' });
  const [reminder, setReminder] = useState({ title: '', description: '', scheduledAt: nowLocal(), repeat: '' });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: getGetChildQueryKey(childId) });
    void client.invalidateQueries({ queryKey: getListChildrenQueryKey() });
    void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  };
  const succeed = (message: string) => {
    setNotice(message);
    setError('');
    setFormKind(null);
    refresh();
  };
  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível concluir.');

  const sections = useMemo(() => query.data ? [
    { key: 'contacts', count: query.data.contacts.length },
    { key: 'care', count: query.data.care.length },
    { key: 'routines', count: query.data.routines.length },
    { key: 'documents', count: query.data.documents.length },
  ] : [], [query.data]);

  if (query.isLoading) return <Screen><LoadingState label="Abrindo o perfil..." /></Screen>;
  if (query.isError || !query.data) return <Screen><ErrorState onRetry={() => void query.refetch()} message="Este perfil não foi encontrado ou você não tem acesso." /></Screen>;
  const child = query.data;

  const openProfile = () => {
    setProfile({ name: child.name, preferredName: child.preferredName || '', birthDate: child.birthDate || '', allergies: child.allergies || '', notes: child.notes || '' });
    setFormKind('profile');
  };

  const changePhoto = async () => {
    try {
      setNotice('');
      setUploadProgress(0);
      const file = await pickImage();
      if (!file) return;
      const objectPath = await uploadPickedFile(file, setUploadProgress);
      await updatePhoto.mutateAsync({ childId, data: { objectPath } });
      succeed('Foto atualizada.');
    } catch (cause) { fail(cause); } finally { setUploadProgress(0); }
  };

  const attachDocument = async () => {
    try {
      setError('');
      setUploadProgress(0);
      const file = await pickDocument();
      if (!file) return;
      const objectPath = await uploadPickedFile(file, setUploadProgress);
      await createDocument.mutateAsync({ childId, data: { name: file.name, objectPath, contentType: file.contentType, size: file.size } });
      succeed('Documento anexado com segurança.');
    } catch (cause) { fail(cause); } finally { setUploadProgress(0); }
  };

  const openDocument = async (name: string, path: string) => {
    const uri = objectUri(path);
    if (!uri) return;
    if (Platform.OS === 'web') {
      await Linking.openURL(uri);
      return;
    }
    try {
      const target = `${FileSystem.cacheDirectory}${name.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
      const downloaded = await FileSystem.downloadAsync(uri, target, {
        headers: getSessionToken() ? { Authorization: `Bearer ${getSessionToken()}` } : undefined,
      });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(downloaded.uri);
      else setNotice(`Arquivo salvo em ${downloaded.uri}`);
    } catch (cause) { fail(cause); }
  };

  const confirmDeleteChild = () => Alert.alert('Remover perfil?', 'Contatos, rotina, documentos e acessos desta criança também serão removidos.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Remover', style: 'destructive', onPress: () => deleteChild.mutate({ childId }, { onSuccess: () => {
      void client.invalidateQueries({ queryKey: getListChildrenQueryKey() });
      void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
      router.replace('/(tabs)/children');
    }, onError: fail }) },
  ]);

  return <Screen>
    <Pressable onPress={() => router.back()} style={styles.back}><Feather name="arrow-left" size={18} color={colors.foreground} /><Text style={[styles.backText, { color: colors.foreground }]}>Crianças</Text></Pressable>
    <InlineNotice message={notice} />
    <InlineNotice message={error} error />
    <View style={styles.profileTop}>
      <Pressable onPress={changePhoto} style={styles.photoWrap}>
        {child.photoUrl ? <Image source={objectSource(child.photoUrl)} style={styles.photo} /> : <View style={[styles.photo, styles.photoFallback, { backgroundColor: colors.accent }]}><Text style={styles.photoEmoji}>🧒</Text></View>}
        <View style={[styles.camera, { backgroundColor: colors.primary }]}><Feather name="camera" size={15} color={colors.primaryForeground} /></View>
      </Pressable>
      <View style={styles.profileCopy}><Text style={[styles.eyebrow, { color: colors.primary }]}>PERFIL DA CRIANÇA</Text><Text style={[styles.name, { color: colors.foreground }]}>{child.preferredName || child.name}</Text><Text style={[styles.meta, { color: colors.mutedForeground }]}>{child.name}{child.birthDate ? ` · ${child.birthDate.split('-').reverse().join('/')}` : ''}</Text></View>
    </View>
    {uploadProgress > 0 ? <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}><View style={[styles.progress, { backgroundColor: colors.primary, width: `${Math.round(uploadProgress * 100)}%` }]} /></View> : null}
    <View style={styles.actions}><PrimaryButton title="Editar perfil" tone="secondary" icon="edit-2" onPress={openProfile} /><PrimaryButton title="Compartilhar" icon="send" onPress={() => router.push('/(tabs)/people')} /></View>
    <GlassCard><Text style={[styles.cardLabel, { color: colors.primary }]}>ALERGIAS</Text><Text style={[styles.notes, { color: colors.foreground }]}>{child.allergies || 'Nenhuma alergia informada.'}</Text><Text style={[styles.cardLabel, { color: colors.primary, marginTop: 14 }]}>OBSERVAÇÕES</Text><Text style={[styles.notes, { color: colors.foreground }]}>{child.notes || 'Nenhuma observação adicionada.'}</Text><View style={styles.stats}>{sections.map(item => <View key={item.key} style={styles.stat}><Text style={[styles.statValue, { color: colors.foreground }]}>{item.count}</Text><Text style={[styles.statLabel, { color: colors.mutedForeground }]}>{item.key}</Text></View>)}</View></GlassCard>

    <SectionHeader title="Contatos importantes" action={<IconAction icon="plus" label="Adicionar contato" onPress={() => setFormKind('contact')} />} />
    {child.contacts.length ? child.contacts.map(item => <GlassCard key={item.id} style={styles.itemCard}><View style={[styles.itemIcon, { backgroundColor: colors.secondary }]}><Feather name="phone" size={17} color={colors.foreground} /></View><View style={styles.itemCopy}><Text style={[styles.itemTitle, { color: colors.foreground }]}>{item.name}</Text><Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>{item.relationship} · {item.phone}</Text></View><IconAction icon="trash-2" label={`Remover contato ${item.name}`} danger onPress={() => deleteContact.mutate({ contactId: item.id }, { onSuccess: () => succeed('Contato removido.'), onError: fail })} /></GlassCard>) : <EmptyState title="Sem contatos" detail="Adicione quem deve ser encontrado rapidamente." />}

    <SectionHeader title="Cuidados" action={<IconAction icon="plus" label="Adicionar cuidado" onPress={() => setFormKind('care')} />} />
    {child.care.length ? child.care.map(item => <GlassCard key={item.id} style={styles.itemCard}><View style={[styles.itemIcon, { backgroundColor: colors.accent }]}><Text>💊</Text></View><View style={styles.itemCopy}><Text style={[styles.itemTitle, { color: colors.foreground }]}>{item.title}</Text><Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>{item.description}{item.time ? ` · ${item.time}` : ''}</Text></View><IconAction icon="trash-2" label={`Remover cuidado ${item.title}`} danger onPress={() => deleteCare.mutate({ careId: item.id }, { onSuccess: () => succeed('Cuidado removido.'), onError: fail })} /></GlassCard>) : <EmptyState title="Sem cuidados registrados" detail="Inclua alergias, medicações e orientações importantes." />}

    <SectionHeader title="Rotina e tarefas" action={<IconAction icon="plus" label="Adicionar tarefa" onPress={() => setFormKind('routine')} />} />
    {child.routines.length ? child.routines.slice(0, 8).map(item => <GlassCard key={item.id} style={styles.itemCard}><View style={[styles.itemIcon, { backgroundColor: colors.warning }]}><Text>🗓️</Text></View><View style={styles.itemCopy}><Text style={[styles.itemTitle, { color: colors.foreground }]}>{item.title}</Text><Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>{item.date.split('-').reverse().join('/')} · {item.time}{item.place ? ` · ${item.place}` : ''}</Text></View><Pill color={item.status === 'done' ? colors.accent : colors.secondary}>{item.status === 'done' ? 'feito' : item.category}</Pill></GlassCard>) : <EmptyState title="Rotina ainda vazia" detail="Planeje tarefas, compromissos e atividades." />}

    <SectionHeader title="Lembretes" action={<IconAction icon="plus" label="Adicionar lembrete" onPress={() => setFormKind('reminder')} />} />
    {child.reminders.length ? child.reminders.map(item => <GlassCard key={item.id} style={styles.itemCard}><View style={[styles.itemIcon, { backgroundColor: colors.lavender }]}><Feather name="bell" size={17} color={colors.foreground} /></View><View style={styles.itemCopy}><Text style={[styles.itemTitle, { color: colors.foreground }]}>{item.title}</Text><Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>{new Date(item.scheduledAt).toLocaleString('pt-BR')}</Text></View><IconAction icon="trash-2" label={`Remover lembrete ${item.title}`} danger onPress={() => deleteReminder.mutate({ reminderId: item.id }, { onSuccess: () => { void client.invalidateQueries({ queryKey: getListFamilyRemindersQueryKey() }); succeed('Lembrete removido.'); }, onError: fail })} /></GlassCard>) : <EmptyState title="Sem lembretes" detail="Crie avisos para não perder nenhum cuidado." />}

    <SectionHeader title="Documentos privados" action={<IconAction icon="paperclip" label="Anexar documento" onPress={attachDocument} />} />
    {child.documents.length ? child.documents.map(item => <GlassCard key={item.id} style={styles.itemCard}><Pressable style={[styles.itemIcon, { backgroundColor: colors.secondary }]} onPress={() => void openDocument(item.name, item.objectPath)}><Feather name="file-text" size={18} color={colors.foreground} /></Pressable><Pressable style={styles.itemCopy} onPress={() => void openDocument(item.name, item.objectPath)}><Text style={[styles.itemTitle, { color: colors.foreground }]}>{item.name}</Text><Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>{Math.max(1, Math.round(item.size / 1024))} KB · privado</Text></Pressable><IconAction icon="trash-2" label={`Remover documento ${item.name}`} danger onPress={() => deleteDocument.mutate({ childId, documentId: item.id }, { onSuccess: () => succeed('Documento removido.'), onError: fail })} /></GlassCard>) : <EmptyState title="Nenhum documento" detail="Anexe receitas, autorizações e arquivos importantes com até 15 MB." action={<PrimaryButton title="Anexar documento" tone="secondary" icon="paperclip" onPress={attachDocument} />} />}

    <View style={styles.dangerZone}><PrimaryButton title="Remover perfil da criança" tone="danger" icon="trash-2" loading={deleteChild.isPending} onPress={confirmDeleteChild} /></View>

    <FormModal visible={formKind === 'profile'} title="Editar perfil" onClose={() => setFormKind(null)}>
      <InlineNotice message={error} error />
      <Field label="Nome completo" value={profile.name} onChangeText={name => setProfile({ ...profile, name })} />
      <Field label="Nome preferido" value={profile.preferredName} onChangeText={preferredName => setProfile({ ...profile, preferredName })} />
      <Field label="Nascimento" value={profile.birthDate} placeholder="AAAA-MM-DD" onChangeText={birthDate => setProfile({ ...profile, birthDate })} />
      <Field label="Alergias" multiline placeholder="Ex.: amendoim, dipirona, nenhuma" value={profile.allergies} onChangeText={allergies => setProfile({ ...profile, allergies })} />
      <Field label="Notas" multiline value={profile.notes} onChangeText={notes => setProfile({ ...profile, notes })} />
      <PrimaryButton title="Salvar alterações" loading={updateChild.isPending} onPress={() => updateChild.mutate({ childId, data: profile }, { onSuccess: () => succeed('Perfil atualizado.'), onError: fail })} />
    </FormModal>

    <FormModal visible={formKind === 'contact'} title="Novo contato" onClose={() => setFormKind(null)}>
      <InlineNotice message={error} error />
      <Field label="Nome" value={contact.name} onChangeText={name => setContact({ ...contact, name })} />
      <Field label="Relação" placeholder="Mãe, pai, pediatra..." value={contact.relationship} onChangeText={relationship => setContact({ ...contact, relationship })} />
      <Field label="Telefone" keyboardType="phone-pad" value={contact.phone} onChangeText={phone => setContact({ ...contact, phone })} />
      <Field label="Observações" multiline value={contact.notes} onChangeText={notes => setContact({ ...contact, notes })} />
      <PrimaryButton title="Salvar contato" loading={createContact.isPending} disabled={contact.name.length < 2 || contact.relationship.length < 2 || contact.phone.length < 8} onPress={() => createContact.mutate({ childId, data: contact }, { onSuccess: () => { setContact({ name: '', relationship: '', phone: '', notes: '' }); succeed('Contato adicionado.'); }, onError: fail })} />
    </FormModal>

    <FormModal visible={formKind === 'care'} title="Novo cuidado" onClose={() => setFormKind(null)}>
      <InlineNotice message={error} error />
      <Field label="Título" value={care.title} onChangeText={title => setCare({ ...care, title })} />
      <Field label="Descrição" multiline value={care.description} onChangeText={description => setCare({ ...care, description })} />
      <Field label="Categoria" value={care.category} onChangeText={category => setCare({ ...care, category })} />
      <Field label="Horário (opcional)" placeholder="14:30" value={care.time} onChangeText={time => setCare({ ...care, time })} />
      <PrimaryButton title="Salvar cuidado" loading={createCare.isPending} disabled={care.title.length < 2 || care.description.length < 2} onPress={() => createCare.mutate({ childId, data: care }, { onSuccess: () => { setCare({ title: '', description: '', category: 'cuidado', time: '' }); succeed('Cuidado adicionado.'); }, onError: fail })} />
    </FormModal>

    <FormModal visible={formKind === 'routine'} title="Nova tarefa ou compromisso" onClose={() => setFormKind(null)}>
      <InlineNotice message={error} error />
      <Field label="Título" value={routine.title} onChangeText={title => setRoutine({ ...routine, title })} />
      <Field label="Detalhes" multiline value={routine.description} onChangeText={description => setRoutine({ ...routine, description })} />
      <Field label="Data" value={routine.date} placeholder="AAAA-MM-DD" onChangeText={date => setRoutine({ ...routine, date })} />
      <Field label="Horário" value={routine.time} placeholder="08:00" onChangeText={time => setRoutine({ ...routine, time })} />
      <Field label="Categoria" value={routine.category} onChangeText={category => setRoutine({ ...routine, category })} />
      <Field label="Local" value={routine.place} onChangeText={place => setRoutine({ ...routine, place })} />
      <PrimaryButton title="Salvar na rotina" loading={createRoutine.isPending} disabled={routine.title.length < 2} onPress={() => createRoutine.mutate({ childId, data: routine }, { onSuccess: () => { setRoutine({ title: '', description: '', date: today(), time: '08:00', category: 'rotina', place: '' }); succeed('Item adicionado à rotina.'); }, onError: fail })} />
    </FormModal>

    <FormModal visible={formKind === 'reminder'} title="Novo lembrete" onClose={() => setFormKind(null)}>
      <InlineNotice message={error} error />
      <Field label="Título" value={reminder.title} onChangeText={title => setReminder({ ...reminder, title })} />
      <Field label="Detalhes" multiline value={reminder.description} onChangeText={description => setReminder({ ...reminder, description })} />
      <Field label="Quando" value={reminder.scheduledAt} placeholder="AAAA-MM-DDTHH:mm" onChangeText={scheduledAt => setReminder({ ...reminder, scheduledAt })} />
      <Field label="Repetição (opcional)" placeholder="diário, semanal..." value={reminder.repeat} onChangeText={repeat => setReminder({ ...reminder, repeat })} />
      <PrimaryButton title="Criar lembrete" loading={createReminder.isPending} disabled={reminder.title.length < 2} onPress={() => createReminder.mutate({ childId, data: { ...reminder, scheduledAt: new Date(reminder.scheduledAt).toISOString() } }, { onSuccess: () => { void client.invalidateQueries({ queryKey: getListFamilyRemindersQueryKey() }); setReminder({ title: '', description: '', scheduledAt: nowLocal(), repeat: '' }); succeed('Lembrete criado.'); }, onError: fail })} />
    </FormModal>
  </Screen>;
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  backText: { fontSize: 14, fontWeight: '700' },
  profileTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  photoWrap: { position: 'relative' },
  photo: { width: 84, height: 84, borderRadius: 28 },
  photoFallback: { alignItems: 'center', justifyContent: 'center' },
  photoEmoji: { fontSize: 35 },
  camera: { position: 'absolute', right: -5, bottom: -5, width: 32, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  profileCopy: { flex: 1, marginLeft: 17 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  name: { marginTop: 6, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  meta: { marginTop: 3, fontSize: 12 },
  progressTrack: { height: 5, borderRadius: 99, overflow: 'hidden', marginBottom: 14 },
  progress: { height: '100%' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  notes: { fontSize: 14, lineHeight: 21 },
  cardLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  stats: { flexDirection: 'row', marginTop: 18, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DDE6EC' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 19, fontWeight: '800' },
  statLabel: { marginTop: 2, fontSize: 9, textTransform: 'capitalize' },
  itemCard: { flexDirection: 'row', alignItems: 'center', marginBottom: 9, padding: 13 },
  itemIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemCopy: { flex: 1, marginHorizontal: 11 },
  itemTitle: { fontSize: 14, fontWeight: '800' },
  itemMeta: { marginTop: 4, fontSize: 11, lineHeight: 16 },
  dangerZone: { marginTop: 34 },
});