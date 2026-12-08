import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Session } from '@supabase/supabase-js';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from './src/lib/supabase';
import { syncRecurring } from './src/lib/recurring';
import { AppLockProvider } from './src/lib/AppLock';
import { DisplayCurrencyProvider } from './src/components/DisplayCurrency';
import { ToastProvider } from './src/components/ToastProvider';
import { ThemeProvider, useThemeMode } from './src/lib/Theme';
import AuthScreen from './src/screens/AuthScreen';
import AppTabs from './src/navigation/AppTabs';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

const styles = StyleSheet.create({
  initContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F6F7FB',
  },
  initContent: {
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: 360,
    width: '100%',
  },
  initIcon: {
    alignItems: 'center',
    backgroundColor: '#5865D9',
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    marginBottom: 24,
    width: 56,
  },
  initTitle: {
    color: '#20263B',
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  initMessage: {
    color: '#697187',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 24,
    textAlign: 'center',
  },
  refreshButton: {
    alignItems: 'center',
    backgroundColor: '#5865D9',
    borderRadius: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 24,
  },
  refreshButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const sessionRequestId = useRef(0);

  const initializeSession = useCallback(async () => {
    const requestId = ++sessionRequestId.current;
    setReady(false);
    setInitError(null);
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const sessionRequest = supabase.auth.getSession();
      const timeout = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('The connection is taking longer than usual. Check your internet and refresh to try again.')),
          10_000
        );
      });
      const { data, error } = await Promise.race([sessionRequest, timeout]);
      if (requestId !== sessionRequestId.current) return;
      if (error) throw error;
      setSession(data.session);
      setReady(true);
    } catch (error: unknown) {
      if (requestId !== sessionRequestId.current) return;
      const message = error instanceof Error ? error.message : String(error);
      setInitError(message);
      setReady(true);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

  }, []);

  useEffect(() => {
    initializeSession();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      sessionRequestId.current += 1;
      setSession(newSession);
      setInitError(null);
      setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [initializeSession]);

  // Create any recurring transactions that have come due and
  // reschedule bill reminders whenever a user is signed in.
  useEffect(() => {
    if (!session) return;
    syncRecurring().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      Alert.alert('Recurring items could not sync', message);
    });
  }, [session?.user.id]);

  if (!ready) {
    return (
      <SafeAreaProvider>
        <View style={styles.initContainer}>
          <View style={styles.initContent}>
            <View style={styles.initIcon}>
              <Ionicons name="wallet-outline" size={27} color="#FFFFFF" />
            </View>
            <Text style={styles.initTitle}>Opening Budgetora</Text>
            <Text style={styles.initMessage}>Checking your account. This may take a few seconds.</Text>
            <ActivityIndicator size="large" color="#5865D9" />
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  if (initError) {
    return (
      <SafeAreaProvider>
        <View style={styles.initContainer}>
          <View style={styles.initContent}>
            <View style={styles.initIcon}>
              <Ionicons name="cloud-offline-outline" size={27} color="#FFFFFF" />
            </View>
            <Text style={styles.initTitle}>Could not start Budgetora</Text>
            <Text style={styles.initMessage}>{initError}</Text>
            <Pressable
              onPress={initializeSession}
              style={styles.refreshButton}
              accessibilityRole="button"
              accessibilityLabel="Refresh and try again"
            >
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
              <Text style={[styles.refreshButtonText, { marginLeft: 8 }]}>Refresh</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  function ThemeStatusBar() {
    const { isDark } = useThemeMode();
    return <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />;
  }

  function AppNavigation({ userId }: { userId: string }) {
    const { isDark } = useThemeMode();
    return (
      <NavigationContainer theme={isDark ? DarkTheme : DefaultTheme}>
        <AppTabs key={userId} userId={userId} />
      </NavigationContainer>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemeStatusBar />
        <ToastProvider>
          <AppLockProvider>
            {session ? (
              <DisplayCurrencyProvider>
                <AppNavigation userId={session.user.id} />
              </DisplayCurrencyProvider>
            ) : (
              <AuthScreen />
            )}
          </AppLockProvider>
        </ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}