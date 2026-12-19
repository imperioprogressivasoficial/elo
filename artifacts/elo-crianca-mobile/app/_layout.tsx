import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ActivityIndicator, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { setBaseUrl, getListFamilyRemindersQueryKey, getListNotificationsQueryKey, useListFamilyReminders, useListNotifications } from '@workspace/api-client-react';
import { SessionProvider, useSession } from '@/lib/session';
import { useColors } from '@/hooks/useColors';
import { configureReminderNotifications, syncReminderNotifications } from '@/lib/reminderNotifications';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();
const domain = process.env.EXPO_PUBLIC_DOMAIN;
setBaseUrl(domain ? `https://${domain}` : null);

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
}

function SessionGate({ children }: { children: React.ReactNode }) {
  const { booting, user } = useSession();
  const colors = useColors();
  const segments = useSegments();
  const router = useRouter();
  const firstSegment = segments[0] as string | undefined;
  const isAuthRoute = firstSegment === 'login' || firstSegment === 'register';
  const isGuestRoute = firstSegment === 'access';

  useEffect(() => {
    if (booting || isGuestRoute) return;
    if (!user && !isAuthRoute) router.replace('/login' as never);
    if (user && isAuthRoute) router.replace('/(tabs)');
  }, [booting, isAuthRoute, isGuestRoute, router, user]);

  if (booting) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator size="large" color={colors.primary} /></View>;
  return children;
}

function NotificationBridge() {
  const { user } = useSession();
  const seen = React.useRef<Set<number> | null>(null);
  const query = useListNotifications({
    query: {
      enabled: Boolean(user),
      queryKey: getListNotificationsQueryKey(),
      refetchInterval: 30_000,
      retry: false,
    },
  });
  const remindersQuery = useListFamilyReminders({
    query: {
      enabled: Boolean(user) && Platform.OS !== 'web',
      queryKey: getListFamilyRemindersQueryKey(),
      refetchInterval: 30_000,
      retry: false,
    },
  });

  useEffect(() => {
    if (!user || Platform.OS === 'web') return;
    void configureReminderNotifications();
  }, [user]);

  useEffect(() => {
    if (!query.data || Platform.OS === 'web') return;
    const ids = new Set(query.data.map(item => item.id));
    const fresh = seen.current
      ? query.data.filter(item => !item.read && !seen.current?.has(item.id))
      : query.data.filter(item => !item.read);
    seen.current = ids;
    fresh.filter(item => item.type !== 'alarm').slice(0, 7).forEach(item => {
      void Notifications.scheduleNotificationAsync({
        content: { title: item.title, body: item.message, data: { notificationId: item.id } },
        trigger: null,
      });
    });
  }, [query.data]);

  useEffect(() => {
    if (!user || Platform.OS === 'web' || !remindersQuery.data) return;
    void syncReminderNotifications(remindersQuery.data);
  }, [remindersQuery.data, user]);

  return null;
}

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerBackTitle: 'Voltar', headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="register" options={{ headerShown: false }} />
      <Stack.Screen name="child/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="access/[token]" options={{ headerShown: false }} />
      <Stack.Screen name="notifications" options={{ headerShown: false }} />
      <Stack.Screen name="shopping-list" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <SessionProvider>
              <KeyboardProvider>
                <SessionGate>
                  <NotificationBridge />
                  <RootLayoutNav />
                </SessionGate>
              </KeyboardProvider>
            </SessionProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
