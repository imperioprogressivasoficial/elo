import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import {
  getGetAccessQueryKey,
  useConfirmAccess,
  useGetAccess,
  useReportIncident,
  useRequestOtp,
  useVerifyOtp,
  type AccessPayload,
} from '@workspace/api-client-react';
import { BrandHeader, GlassCard, Pill, RowIcon, Screen } from '@/components/MobileUI';
import { ErrorState, Field, InlineNotice, LoadingState, PrimaryButton, SectionHeader } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';

export default function GuestAccessScreen() {
  const colors = useColors();
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const stateQuery = useGetAccess(token, { query: { enabled: Boolean(token), queryKey: getGetAccessQueryKey(token), retry: false } });
  const requestOtp = useRequestOtp();
  const verifyOtp = useVerifyOtp();
  const confirm = useConfirmAccess();
  const report = useReportIncident();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [developmentCode, setDevelopmentCode] = useState('');
  const [payload, setPayload] = useState<AccessPayload | null>(null);
  const [incident, setIncident] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível continuar.');

  if (stateQuery.isLoading) return <Screen><LoadingState label="Validando acesso seguro..." /></Screen>;
  if (stateQuery.isError || !stateQuery.data) return <Screen><BrandHeader title="Este acesso não está disponível." subtitle="O link pode ter expirado, sido revogado ou estar incorreto." /><ErrorState onRetry={() => void stateQuery.refetch()} /></Screen>;
  const state = stateQuery.data;

  if (!payload) return <Screen>
    <BrandHeader eyebrow="ACESSO TEMPORÁRIO" title={`Informações de ${state.childName}`} subtitle={`${state.sharedBy} compartilhou informações com ${state.recipientName}.`} />
    <GlassCard>
      <Pill color={colors.secondary}>verificação por telefone</Pill>
      <Text style={[styles.explanation, { color: colors.mutedForeground }]}>Para proteger os dados da criança, informe o mesmo telefone usado no convite e confirme o código de seis dígitos.</Text>
      <InlineNotice message={notice} /><InlineNotice message={error} error />
      <Field label="Telefone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      {otpRequested ? <>
        <Field label="Código de confirmação" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode} />
        {developmentCode ? <View style={[styles.devCode, { backgroundColor: colors.warning }]}><Text style={[styles.devCodeText, { color: colors.foreground }]}>Código de desenvolvimento: {developmentCode}</Text></View> : null}
        <PrimaryButton title="Confirmar e abrir" loading={verifyOtp.isPending} disabled={code.length !== 6} onPress={() => {
          setError('');
          verifyOtp.mutate({ token, data: { phone, code } }, { onSuccess: data => { setPayload(data); setNotice('Telefone confirmado.'); }, onError: fail });
        }} />
      </> : <PrimaryButton title="Enviar código" loading={requestOtp.isPending} disabled={phone.length < 8} onPress={() => {
        setError('');
        requestOtp.mutate({ token, data: { phone } }, { onSuccess: data => { setOtpRequested(true); setDevelopmentCode(data.developmentCode ?? ''); setNotice(data.message); }, onError: fail });
      }} />}
    </GlassCard>
  </Screen>;

  return <Screen>
    <BrandHeader eyebrow="ACESSO VERIFICADO" title={payload.childName} subtitle={`Compartilhado por ${payload.sharedBy} para ${payload.recipientName}.`} />
    <InlineNotice message={notice} /><InlineNotice message={error} error />
    <GlassCard style={[styles.summary, { backgroundColor: colors.accent }]}><Text style={[styles.summaryTitle, { color: colors.foreground }]}>{payload.purpose}</Text><Text style={[styles.summaryMeta, { color: colors.mutedForeground }]}>{payload.validUntil ? `Disponível até ${new Date(payload.validUntil).toLocaleString('pt-BR')}` : 'Sem data definida'} · somente leitura</Text></GlassCard>

    {payload.contacts.length ? <><SectionHeader title="Contatos importantes" />{payload.contacts.map(item => <GlassCard key={item.id} style={styles.row}><RowIcon emoji="📞" color={colors.secondary} /><View style={styles.copy}><Text style={[styles.title, { color: colors.foreground }]}>{item.name}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{item.relationship} · {item.phone}</Text></View></GlassCard>)}</> : null}
    {payload.care.length ? <><SectionHeader title="Cuidados" />{payload.care.map(item => <GlassCard key={item.id} style={styles.row}><RowIcon emoji="💊" color={colors.accent} /><View style={styles.copy}><Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{item.description}{item.time ? ` · ${item.time}` : ''}</Text></View></GlassCard>)}</> : null}
    {payload.routines.length ? <><SectionHeader title="Rotina compartilhada" />{payload.routines.map(item => <GlassCard key={item.id} style={styles.row}><RowIcon emoji="🗓️" color={colors.warning} /><View style={styles.copy}><Text style={[styles.title, { color: colors.foreground }]}>{item.title}</Text><Text style={[styles.detail, { color: colors.mutedForeground }]}>{item.date.split('-').reverse().join('/')} · {item.time} · {item.place || item.description}</Text></View></GlassCard>)}</> : null}

    <View style={styles.actionBlock}><PrimaryButton title={payload.confirmed ? 'Leitura já confirmada' : 'Confirmar que li'} icon="check-circle" disabled={payload.confirmed} loading={confirm.isPending} onPress={() => confirm.mutate({ token, data: {} }, { onSuccess: () => { setPayload({ ...payload, confirmed: true }); setNotice('Leitura confirmada para o responsável.'); }, onError: fail })} /></View>
    <SectionHeader title="Comunicar ocorrência" />
    <GlassCard><Field label="Mensagem para o responsável" multiline placeholder="Conte de forma objetiva o que aconteceu." value={incident} onChangeText={setIncident} /><PrimaryButton title="Enviar ocorrência" tone="secondary" icon="alert-triangle" loading={report.isPending} disabled={incident.length < 2} onPress={() => report.mutate({ token, data: { message: incident } }, { onSuccess: () => { setIncident(''); setNotice('Ocorrência enviada ao responsável.'); }, onError: fail })} /></GlassCard>
  </Screen>;
}

const styles = StyleSheet.create({
  explanation: { marginTop: 16, marginBottom: 18, fontSize: 13, lineHeight: 20 },
  devCode: { borderRadius: 14, padding: 12, marginBottom: 14, alignItems: 'center' },
  devCodeText: { fontSize: 13, fontWeight: '800' },
  summary: { marginBottom: 6 },
  summaryTitle: { fontSize: 16, fontWeight: '800' },
  summaryMeta: { marginTop: 7, fontSize: 11, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, padding: 13 },
  copy: { flex: 1, marginLeft: 12 },
  title: { fontSize: 14, fontWeight: '800' },
  detail: { marginTop: 4, fontSize: 11, lineHeight: 16 },
  actionBlock: { marginTop: 24 },
});