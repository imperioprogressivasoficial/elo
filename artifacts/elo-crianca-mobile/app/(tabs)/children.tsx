import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { getGetDashboardQueryKey, getListChildrenQueryKey, useCreateChild, useListChildren } from '@workspace/api-client-react';
import { BrandHeader, FadeIn, GlassCard, Pill, PressableScale, RowIcon, Screen } from '@/components/MobileUI';
import { EmptyState, ErrorState, Field, FormModal, InlineNotice, LoadingState, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { objectSource, pickImage, uploadPickedFile, type PickedFile } from '@/lib/uploads';

const initialForm = { name: '', preferredName: '', birthDate: '', allergies: '', notes: '' };

export default function ChildrenScreen() {
  const colors = useColors();
  const router = useRouter();
  const client = useQueryClient();
  const query = useListChildren({ query: { queryKey: getListChildrenQueryKey() } });
  const create = useCreateChild();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState<PickedFile | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const save = async () => {
    setError('');
    if (form.name.trim().length < 2) { setError('Informe o nome completo.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate)) { setError('Informe a data no formato AAAA-MM-DD.'); return; }
    try {
      const photoUrl = photo ? await uploadPickedFile(photo, setUploadProgress) : undefined;
      const child = await create.mutateAsync({ data: { ...form, photoUrl } });
        void client.invalidateQueries({ queryKey: getListChildrenQueryKey() });
        void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
        setForm(initialForm);
        setPhoto(null);
        setUploadProgress(0);
        setOpen(false);
        router.push(`/child/${child.id}` as never);
    } catch (cause) {
      setUploadProgress(0);
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar.');
    }
  };
  const choosePhoto = async () => {
    try { setPhoto(await pickImage()); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível escolher a foto.'); }
  };

  if (query.isLoading) return <Screen><LoadingState label="Buscando perfis..." /></Screen>;
  if (query.isError) return <Screen><ErrorState onRetry={() => void query.refetch()} /></Screen>;
  const children = query.data ?? [];

  return <Screen>
    <FadeIn><BrandHeader eyebrow="SEU CÍRCULO" title="Crianças" subtitle="Perfis essenciais para cuidar com mais tranquilidade." /></FadeIn>
    <FadeIn delay={100}>
      <View style={styles.heading}><Text style={[styles.count, { color: colors.foreground }]}>{children.length} {children.length === 1 ? 'perfil' : 'perfis'}</Text><PrimaryButton title="Nova criança" icon="plus" onPress={() => setOpen(true)} /></View>
      {children.length ? children.map((child, index) => <PressableScale key={child.id} onPress={() => router.push(`/child/${child.id}` as never)} testID={`child-${child.id}`}>
        <GlassCard style={styles.card}>
          {child.photoUrl ? <Image source={objectSource(child.photoUrl)} style={styles.photo} /> : <RowIcon emoji={index % 2 ? '👧' : '🧒'} color={index === 1 ? colors.secondary : colors.accent} />}
          <View style={styles.copy}><Text style={[styles.name, { color: colors.foreground }]}>{child.preferredName || child.name}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{child.nextEvent || child.status}</Text></View><Pill color={colors.accent}>abrir</Pill>
        </GlassCard>
      </PressableScale>) : <EmptyState title="Ainda não há crianças aqui" detail="Crie um perfil para reunir fotos, contatos, cuidados, documentos e rotina." action={<PrimaryButton title="Criar primeiro perfil" onPress={() => setOpen(true)} />} />}
    </FadeIn>
    <FormModal visible={open} title="Nova criança" subtitle="Comece com as informações essenciais." onClose={() => setOpen(false)}>
      <InlineNotice message={error} error />
      <Pressable onPress={() => void choosePhoto()} style={styles.photoPicker}><View style={styles.photoPreview}>{photo ? <Image source={{ uri: photo.uri }} style={styles.photoPreviewImage} /> : <Text style={styles.photoEmoji}>📷</Text>}</View><View><Text style={[styles.photoTitle, { color: colors.foreground }]}>{photo ? 'Trocar foto' : 'Adicionar foto'}</Text><Text style={[styles.photoDetail, { color: colors.mutedForeground }]}>Opcional · toque para escolher</Text></View></Pressable>
      {uploadProgress > 0 ? <Text style={[styles.uploadText, { color: colors.primary }]}>Enviando foto: {Math.round(uploadProgress * 100)}%</Text> : null}
      <Field label="Nome completo" value={form.name} onChangeText={name => setForm({ ...form, name })} />
      <Field label="Como prefere chamar" value={form.preferredName} onChangeText={preferredName => setForm({ ...form, preferredName })} />
      <Field label="Data de nascimento" placeholder="AAAA-MM-DD" value={form.birthDate} onChangeText={birthDate => setForm({ ...form, birthDate })} />
      <Field label="Alergias" placeholder="Ex.: amendoim, dipirona, nenhuma" multiline value={form.allergies} onChangeText={allergies => setForm({ ...form, allergies })} />
      <Field label="Notas importantes" multiline value={form.notes} onChangeText={notes => setForm({ ...form, notes })} />
      <PrimaryButton title="Salvar perfil" loading={create.isPending || uploadProgress > 0} disabled={form.name.trim().length < 2 || uploadProgress > 0} onPress={() => void save()} />
    </FormModal>
  </Screen>;
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  count: { fontSize: 20, fontWeight: '800' },
  card: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  copy: { flex: 1, marginLeft: 12 },
  name: { fontSize: 16, fontWeight: '800' },
  detail: { marginTop: 4, fontSize: 13 },
  photo: { width: 42, height: 42, borderRadius: 15 },
  photoPicker: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  photoPreview: { width: 58, height: 58, borderRadius: 19, backgroundColor: '#E3F4FB', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoPreviewImage: { width: '100%', height: '100%' },
  photoEmoji: { fontSize: 24 },
  photoTitle: { fontSize: 13, fontWeight: '800' },
  photoDetail: { marginTop: 3, fontSize: 11 },
  uploadText: { marginTop: -8, marginBottom: 12, fontSize: 11, fontWeight: '700' },
});