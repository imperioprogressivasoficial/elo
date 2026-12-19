import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { BrandHeader, BetaBanner, GlassCard } from '@/components/MobileUI';
import { Field, InlineNotice, PrimaryButton } from '@/components/AppUI';
import { useColors } from '@/hooks/useColors';
import { useSession } from '@/lib/session';

function friendlyError(error: unknown) {
  return error instanceof Error ? error.message.replace(/^HTTP \d+ [^:]+:\s*/, '') : 'Não foi possível entrar.';
}

function LoginLoading() {
  const colors = useColors();
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 720, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 720, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
  }, [progress]);
  const motion = useAnimatedStyle(() => ({
    opacity: 0.78 + progress.value * 0.22,
    transform: [
      { scale: 0.94 + progress.value * 0.08 },
      { rotate: `${(progress.value - 0.5) * 3}deg` },
    ],
  }));
  return <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]} testID="login-loading">
    <Animated.View style={[styles.loadingLogo, motion]}>
      <View style={[styles.loadingCircle, { borderColor: colors.primary }]} />
      <View style={[styles.loadingCircle, styles.loadingCircleRight, { borderColor: colors.primary }]} />
    </Animated.View>
    <Text style={[styles.loadingTitle, { color: colors.foreground }]}>Entrando no ELO</Text>
    <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>Preparando seu círculo de cuidado...</Text>
  </View>;
}

export default function LoginScreen() {
  const colors = useColors();
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    setPending(true);
    try {
      await session.login({ email: email.trim(), password });
      router.replace('/(tabs)');
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setPending(false);
    }
  };

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top']}>
    <BetaBanner />
    <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Image source={require('../assets/images/login-hero.png')} accessibilityLabel="Ilustração de uma família se cuidando" style={styles.heroImage} />
      <BrandHeader eyebrow="ELO CRIANÇA" title="Que bom ter você aqui." subtitle="Entre para cuidar, organizar e compartilhar com segurança." animateLogo />
      <GlassCard>
        <InlineNotice message={error} error />
        <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" testID="input-login-email" />
        <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" testID="input-login-password" />
        <PrimaryButton title="Entrar" icon="log-in" loading={pending} disabled={!email || !password} onPress={submit} />
      </GlassCard>
      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.mutedForeground }]}>Ainda não tem uma conta?</Text>
        <Pressable onPress={() => router.push('/register' as never)} testID="link-register"><Text style={[styles.link, { color: colors.primary }]}>Criar conta familiar</Text></Pressable>
      </View>
    </KeyboardAwareScrollView>
    {pending ? <LoginLoading /> : null}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, paddingBottom: 50 },
  heroImage: { width: '100%', height: 150, borderRadius: 26, marginBottom: 20, backgroundColor: '#EAF7F7' },
  footer: { marginTop: 22, alignItems: 'center', gap: 7 },
  footerText: { fontSize: 13 },
  link: { fontSize: 14, fontWeight: '800' },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  loadingLogo: { height: 116, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  loadingCircle: { width: 88, height: 88, borderRadius: 44, borderWidth: 8 },
  loadingCircleRight: { marginLeft: -28 },
  loadingTitle: { marginTop: 18, fontSize: 25, fontWeight: '900', letterSpacing: -0.6 },
  loadingText: { marginTop: 7, fontSize: 13 },
});