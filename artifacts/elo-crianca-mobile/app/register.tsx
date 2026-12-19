import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { BrandHeader, BetaBanner, GlassCard } from '@/components/MobileUI';
import { Field, InlineNotice, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { useSession } from '@/lib/session';
import type { RegisterInput } from '@workspace/api-client-react';

const relationships: RegisterInput['relationship'][] = ['Mãe', 'Pai', 'Avó/Avô', 'Tutor(a)', 'Outro responsável'];

export default function RegisterScreen() {
  const colors = useColors();
  const router = useRouter();
  const session = useSession();
  const [form, setForm] = useState({ name: '', email: '', phone: '', relationship: 'Mãe' as RegisterInput['relationship'], password: '' });
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    setPending(true);
    try {
      await session.register({ ...form, email: form.email.trim(), termsAccepted: accepted });
      router.replace('/(tabs)');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível criar a conta.');
    } finally {
      setPending(false);
    }
  };

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
    <BetaBanner />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <BrandHeader eyebrow="COMECE PELO ESSENCIAL" title="Sua conta familiar." subtitle="Crie um espaço privado para organizar o cuidado." />
      <GlassCard>
        <InlineNotice message={error} error />
        <Field label="Seu nome" value={form.name} onChangeText={name => setForm({ ...form, name })} autoComplete="name" />
        <Field label="E-mail" value={form.email} onChangeText={email => setForm({ ...form, email })} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label="Telefone" value={form.phone} onChangeText={phone => setForm({ ...form, phone })} keyboardType="phone-pad" autoComplete="tel" />
        <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Seu vínculo com a criança</Text>
        <View style={styles.relationships}>{relationships.map(item => <Pressable key={item} onPress={() => setForm({ ...form, relationship: item })} style={[styles.relationship, { backgroundColor: form.relationship === item ? colors.primary : colors.card, borderColor: form.relationship === item ? colors.primary : colors.border }]}><Text style={{ color: form.relationship === item ? colors.primaryForeground : colors.foreground, fontSize: 12, fontWeight: '700' }}>{item}</Text></Pressable>)}</View>
        <Field label="Senha (mínimo 6 caracteres)" value={form.password} onChangeText={password => setForm({ ...form, password })} secureTextEntry autoComplete="new-password" />
        <Pressable onPress={() => setAccepted(value => !value)} style={styles.terms}>
          <View style={[styles.checkbox, { backgroundColor: accepted ? colors.primary : colors.card, borderColor: accepted ? colors.primary : colors.border }]}>{accepted ? <Text style={{ color: colors.primaryForeground }}>✓</Text> : null}</View>
          <Text style={[styles.termsText, { color: colors.mutedForeground }]}>Aceito os termos e a política de privacidade do beta.</Text>
        </Pressable>
        <PrimaryButton title="Criar minha conta" loading={pending} disabled={!form.name || !form.email || form.phone.length < 8 || form.password.length < 6 || !accepted} onPress={submit} />
      </GlassCard>
      <Pressable style={styles.back} onPress={() => router.back()}><Text style={[styles.link, { color: colors.primary }]}>Já tenho conta</Text></Pressable>
    </KeyboardAwareScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, paddingBottom: 50 },
  terms: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  checkbox: { width: 24, height: 24, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  termsText: { flex: 1, fontSize: 12, lineHeight: 18 },
  back: { alignItems: 'center', padding: 18 },
  link: { fontSize: 14, fontWeight: '800' },
  fieldLabel: { marginBottom: 8, fontSize: 13, fontWeight: '800' },
  relationships: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  relationship: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 9 },
});