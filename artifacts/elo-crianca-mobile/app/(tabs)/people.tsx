import React, { useState } from 'react';
import { Alert, Share as NativeShare, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetDashboardQueryKey,
  getListFamilyMembersQueryKey,
  getListNotificationsQueryKey,
  getListSharesQueryKey,
  useCreateShare,
  useCreateFamilyMember,
  useDeleteFamilyMember,
  useListChildren,
  useListFamilyMembers,
  useListShares,
  useRegenerateShareLink,
  useRevokeShare,
  useUpdateFamilyMember,
  type FamilyMember,
} from '@workspace/api-client-react';
import { BrandHeader, FadeIn, GlassCard, Pill, RowIcon, Screen } from '@/components/MobileUI';
import { ChoiceChips, EmptyState, ErrorState, Field, FormModal, IconAction, InlineNotice, LoadingState, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';

const permissions = ['contacts', 'care', 'routine', 'exit', 'emergency'];
const permissionLabels: Record<string, string> = { contacts: 'Contatos', care: 'Cuidados', routine: 'Rotina', exit: 'Saídas', emergency: 'Emergência' };
const relationships = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'];

export default function PeopleScreen() {
  const colors = useColors();
  const client = useQueryClient();
  const sharesQuery = useListShares({ query: { queryKey: getListSharesQueryKey() } });
  const membersQuery = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const childrenQuery = useListChildren();
  const create = useCreateShare();
  const createMember = useCreateFamilyMember();
  const updateMember = useUpdateFamilyMember();
  const deleteMember = useDeleteFamilyMember();
  const regenerateLink = useRegenerateShareLink();
  const revoke = useRevokeShare();
  const [open, setOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMember | null>(null);
  const [memberForm, setMemberForm] = useState({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' });
  const [form, setForm] = useState({ childId: 0, recipientName: '', recipientPhone: '', recipientType: 'Pessoa de confiança', purpose: '', permissions: ['contacts', 'care', 'routine'], validUntil: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const refresh = () => {
    void client.invalidateQueries({ queryKey: getListSharesQueryKey() });
    void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    void client.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  };
  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível concluir.');
  const shareLink = async (link: string | null) => {
    if (!link) return;
    await NativeShare.share({ title: 'Acesso ELO Criança', message: `Você recebeu um acesso temporário do ELO Criança:\n${link}`, url: link });
  };
  const shareExisting = (shareId: number, link: string | null) => {
    if (link) {
      void shareLink(link);
      return;
    }
    regenerateLink.mutate({ shareId }, {
      onSuccess: regenerated => {
        refresh();
        setNotice('Um novo link foi gerado; o anterior deixou de funcionar.');
        void shareLink(regenerated.link);
      },
      onError: fail,
    });
  };
  const save = () => {
    setError('');
    const childId = form.childId || childrenQuery.data?.[0]?.id || 0;
    create.mutate({ data: { ...form, childId, validUntil: form.validUntil ? new Date(form.validUntil).toISOString() : null } }, {
      onSuccess: created => {
        refresh();
        setOpen(false);
        setNotice('Acesso criado. Compartilhe o link com a pessoa.');
        setForm({ childId: 0, recipientName: '', recipientPhone: '', recipientType: 'Pessoa de confiança', purpose: '', permissions: ['contacts', 'care', 'routine'], validUntil: '' });
        void shareLink(created.link);
      },
      onError: fail,
    });
  };
  const refreshMembers = () => {
    void client.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
    void client.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  };
  const openNewMember = () => {
    setEditingMember(null);
    setMemberForm({ name: '', email: '', phone: '', relationship: 'Outro responsável', password: '' });
    setMemberOpen(true);
  };
  const saveMember = () => {
    setError('');
    if (editingMember) {
      updateMember.mutate({ memberId: editingMember.id, data: { name: memberForm.name, phone: memberForm.phone, relationship: memberForm.relationship as 'Mãe' } }, {
        onSuccess: () => { setMemberOpen(false); setEditingMember(null); refreshMembers(); setNotice('Pessoa atualizada.'); },
        onError: fail,
      });
      return;
    }
    createMember.mutate({ data: { ...memberForm, relationship: memberForm.relationship as 'Mãe' } }, {
      onSuccess: () => { setMemberOpen(false); refreshMembers(); setNotice('Acesso criado. A pessoa já pode entrar com e-mail e senha.'); },
      onError: fail,
    });
  };

  if (sharesQuery.isLoading) return <Screen><LoadingState label="Buscando acessos..." /></Screen>;
  if (sharesQuery.isError) return <Screen><ErrorState onRetry={() => void sharesQuery.refetch()} /></Screen>;
  const shares = sharesQuery.data ?? [];
  const children = childrenQuery.data ?? [];

  return <Screen>
    <FadeIn><BrandHeader eyebrow="LIMITES CLAROS" title="Pessoas e acessos" subtitle="Compartilhe somente o necessário, com prazo e revogação imediata." /></FadeIn>
    <InlineNotice message={notice} /><InlineNotice message={error} error />
    <View style={styles.circleHeader}><View><Text style={[styles.sectionTitle, { color: colors.foreground }]}>Meu círculo</Text><Text style={[styles.sectionHint, { color: colors.mutedForeground }]}>Pessoas com conta própria</Text></View><PrimaryButton title="Criar acesso" icon="user-plus" onPress={openNewMember} /></View>
    {membersQuery.data?.length ? membersQuery.data.map(member => <GlassCard key={member.id} style={styles.person}><View style={[styles.memberAvatar, { backgroundColor: colors.accent }]}><Text style={[styles.memberAvatarText, { color: colors.accentForeground }]}>{member.name.slice(0, 1).toUpperCase()}</Text></View><View style={styles.copy}><Text style={[styles.personName, { color: colors.foreground }]}>{member.name}</Text><Text style={[styles.personDetail, { color: colors.mutedForeground }]}>{member.relationship} · {member.email}</Text><Text style={[styles.personDetail, { color: colors.mutedForeground }]}>{member.phone}</Text></View><View style={styles.itemActions}><IconAction icon="edit-2" label={`Editar ${member.name}`} onPress={() => { setEditingMember(member); setMemberForm({ name: member.name, email: member.email, phone: member.phone, relationship: member.relationship, password: '' }); setMemberOpen(true); }} /><IconAction icon="trash-2" label={`Remover ${member.name}`} danger onPress={() => Alert.alert('Remover pessoa?', 'Ela perderá o acesso ao círculo.', [{ text: 'Cancelar' }, { text: 'Remover', style: 'destructive', onPress: () => deleteMember.mutate({ memberId: member.id }, { onSuccess: () => { refreshMembers(); setNotice('Pessoa removida.'); }, onError: fail }) }])} /></View></GlassCard>) : <GlassCard style={styles.circleEmpty}><Text style={[styles.circleEmptyTitle, { color: colors.foreground }]}>Ainda não há outro responsável</Text><Text style={[styles.circleEmptyText, { color: colors.mutedForeground }]}>Crie uma conta para dividir o cuidado com segurança.</Text></GlassCard>}
    <GlassCard style={[styles.highlight, { backgroundColor: colors.accent, borderColor: colors.border }]}><Text style={styles.highlightEmoji}>🛡️</Text><View style={styles.copy}><Text style={[styles.highlightTitle, { color: colors.foreground }]}>Você mantém o controle</Text><Text style={[styles.highlightText, { color: colors.mutedForeground }]}>O convidado acessa pelo link, confirma o telefone por OTP e só vê as categorias permitidas.</Text></View></GlassCard>
    <View style={styles.heading}><Text style={[styles.sectionTitle, { color: colors.foreground }]}>Acessos</Text><PrimaryButton title="Novo acesso" icon="link" disabled={!children.length} onPress={() => setOpen(true)} /></View>
    {shares.length ? shares.map(item => <GlassCard key={item.id} style={styles.person}>
      <RowIcon emoji={item.status === 'active' ? '👤' : '🔒'} color={item.status === 'active' ? colors.secondary : colors.muted} />
      <View style={styles.copy}><Text style={[styles.personName, { color: colors.foreground }]}>{item.recipientName}</Text><Text style={[styles.personDetail, { color: colors.mutedForeground }]}>{item.childName} · {item.recipientType}{item.validUntil ? ` · até ${new Date(item.validUntil).toLocaleDateString('pt-BR')}` : ''}</Text><Text style={[styles.permissionText, { color: colors.mutedForeground }]}>{item.permissions.map(permission => permissionLabels[permission] || permission).join(', ')}</Text></View>
      <View style={styles.itemActions}>{item.status === 'active' ? <IconAction icon="share-2" label={`Compartilhar acesso de ${item.recipientName}`} onPress={() => shareExisting(item.id, item.link)} /> : null}{item.status === 'active' ? <IconAction icon="slash" label={`Revogar acesso de ${item.recipientName}`} danger onPress={() => Alert.alert('Revogar acesso?', 'O link deixará de funcionar imediatamente.', [{ text: 'Cancelar' }, { text: 'Revogar', style: 'destructive', onPress: () => revoke.mutate({ shareId: item.id }, { onSuccess: () => { refresh(); setNotice('Acesso revogado.'); }, onError: fail }) }])} /> : <Pill color={colors.muted}>{item.status}</Pill>}</View>
    </GlassCard>) : <EmptyState title="Nenhum acesso criado" detail="Crie um link temporário para escola, familiar, cuidador ou profissional." action={children.length ? <PrimaryButton title="Criar acesso" onPress={() => setOpen(true)} /> : undefined} />}

    <FormModal visible={memberOpen} title={editingMember ? 'Editar pessoa' : 'Criar acesso'} subtitle={editingMember ? 'Atualize os dados do responsável.' : 'A pessoa entra com o próprio e-mail e senha.'} onClose={() => setMemberOpen(false)}>
      <Field label="Nome completo" value={memberForm.name} onChangeText={name => setMemberForm({ ...memberForm, name })} />
      <Field label="E-mail de acesso" keyboardType="email-address" autoCapitalize="none" editable={!editingMember} value={memberForm.email} onChangeText={email => setMemberForm({ ...memberForm, email })} />
      <Field label="Celular" keyboardType="phone-pad" value={memberForm.phone} onChangeText={phone => setMemberForm({ ...memberForm, phone })} />
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Parentesco</Text>
      <View style={styles.childOptions}>{relationships.map(relationship => <PillButton key={relationship} active={memberForm.relationship === relationship} label={relationship} onPress={() => setMemberForm({ ...memberForm, relationship })} />)}</View>
      {!editingMember && <Field label="Senha" secureTextEntry value={memberForm.password} onChangeText={password => setMemberForm({ ...memberForm, password })} />}
      <PrimaryButton title={editingMember ? 'Salvar alterações' : 'Criar acesso'} loading={createMember.isPending || updateMember.isPending} disabled={memberForm.name.length < 2 || memberForm.phone.length < 8 || (!editingMember && (memberForm.email.length < 5 || memberForm.password.length < 6))} onPress={saveMember} />
    </FormModal>
    <FormModal visible={open} title="Novo acesso temporário" subtitle="Escolha exatamente o que poderá ser consultado." onClose={() => setOpen(false)}>
      <InlineNotice message={error} error />
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Criança</Text>
      <View style={styles.childOptions}>{children.map(child => <PillButton key={child.id} active={(form.childId || children[0]?.id) === child.id} label={child.preferredName || child.name} onPress={() => setForm({ ...form, childId: child.id })} />)}</View>
      <Field label="Nome da pessoa" value={form.recipientName} onChangeText={recipientName => setForm({ ...form, recipientName })} />
      <Field label="Telefone" keyboardType="phone-pad" value={form.recipientPhone} onChangeText={recipientPhone => setForm({ ...form, recipientPhone })} />
      <Field label="Tipo de vínculo" placeholder="Escola, avó, cuidadora..." value={form.recipientType} onChangeText={recipientType => setForm({ ...form, recipientType })} />
      <Field label="Finalidade" multiline placeholder="Por que este acesso está sendo criado?" value={form.purpose} onChangeText={purpose => setForm({ ...form, purpose })} />
      <Field label="Validade (opcional)" placeholder="AAAA-MM-DDTHH:mm" value={form.validUntil} onChangeText={validUntil => setForm({ ...form, validUntil })} />
      <Text style={[styles.formLabel, { color: colors.foreground }]}>Pode consultar (selecione uma ou mais)</Text>
      <ChoiceChips values={permissions} selected={form.permissions} onChange={next => setForm({ ...form, permissions: next })} />
      <PrimaryButton title="Criar e compartilhar link" loading={create.isPending} disabled={form.recipientName.length < 2 || form.recipientPhone.length < 8 || form.purpose.length < 2 || !form.permissions.length} onPress={save} />
    </FormModal>
  </Screen>;
}

function PillButton({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  const colors = useColors();
  return <Text onPress={onPress} style={[styles.childOption, { color: active ? colors.primaryForeground : colors.foreground, backgroundColor: active ? colors.primary : colors.card, borderColor: active ? colors.primary : colors.border }]}>{label}</Text>;
}

const styles = StyleSheet.create({
  circleHeader: { marginTop: 4, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionHint: { marginTop: 3, fontSize: 11 },
  memberAvatar: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  memberAvatarText: { fontSize: 17, fontWeight: '800' },
  circleEmpty: { marginBottom: 22, padding: 15 },
  circleEmptyTitle: { fontSize: 14, fontWeight: '800' },
  circleEmptyText: { marginTop: 4, fontSize: 12, lineHeight: 18 },
  highlight: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 24 },
  highlightEmoji: { fontSize: 26 },
  copy: { flex: 1, marginLeft: 12 },
  highlightTitle: { fontSize: 16, fontWeight: '800' },
  highlightText: { marginTop: 5, fontSize: 13, lineHeight: 19 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  person: { flexDirection: 'row', alignItems: 'center', marginBottom: 9, padding: 13 },
  personName: { fontSize: 15, fontWeight: '800' },
  personDetail: { marginTop: 4, fontSize: 11, lineHeight: 16 },
  permissionText: { marginTop: 3, fontSize: 10, textTransform: 'capitalize' },
  itemActions: { gap: 7, alignItems: 'center' },
  formLabel: { marginBottom: 8, fontSize: 13, fontWeight: '800' },
  childOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  childOption: { overflow: 'hidden', borderWidth: 1, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 9, fontSize: 12, fontWeight: '800' },
});