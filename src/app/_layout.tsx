import { AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold } from '@expo-google-fonts/atkinson-hyperlegible';
import { Lexend_400Regular, Lexend_500Medium, Lexend_600SemiBold, Lexend_700Bold } from '@expo-google-fonts/lexend';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { UnlockHost } from '@/components/rewards';
import { ToastHost } from '@/components/ui';
import { onSaveUnreadable, useStore } from '@/lib/store';
import { motion, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Shown instead of the app if a screen throws while drawing, so a release build does not just close.
 * Plain components and fixed colours only: the theme or the store could be what failed.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#F1F3FB', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: '700', color: '#0E0E13', textAlign: 'center' }}>
        Something went wrong
      </Text>
      <Text style={{ fontSize: 17, color: '#5A5D6B', textAlign: 'center' }}>Your words are still saved on this phone.</Text>
      <Pressable
        onPress={() => void retry()}
        accessibilityRole="button"
        style={{ marginTop: 16, backgroundColor: '#3F51E0', borderRadius: 16, paddingVertical: 16, paddingHorizontal: 32 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#FFFFFF' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Lexend_400Regular, Lexend_500Medium, Lexend_600SemiBold, Lexend_700Bold,
    PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
    AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold,
  });
  // A font that fails to load falls back to the system font rather than holding the splash screen.
  const fontsReady = fontsLoaded || !!fontError;
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const { c, dark, reduceMotion } = useTheme();

  useEffect(() => {
    const done = () => setHydrated(true);
    const offFinish = useStore.persist.onFinishHydration(done);
    const offUnreadable = onSaveUnreadable(done);
    return () => {
      offFinish();
      offUnreadable();
    };
  }, []);
  useEffect(() => {
    if (fontsReady && hydrated) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady, hydrated]);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.canvas).catch(() => {});
  }, [c.canvas]);
  // Coming back to the app on a new day (on any tab) rolls the day over: quests, the daily goal, freezes.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const s = useStore.getState();
      if (state === 'active' && s.onboarded) s.tick();
    });
    return () => sub.remove();
  }, []);

  if (!fontsReady || !hydrated) return <View style={{ flex: 1, backgroundColor: c.canvas }} />;

  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* On a wide screen the app stays a phone-width column. */}
      <View style={{ flex: 1, backgroundColor: dark ? '#07080A' : c.surface2, alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 480, backgroundColor: c.canvas, overflow: 'hidden' }}>
          <ToastHost>
            {/* Celebrations sit above every screen. */}
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: c.canvas },
                animation: reduceMotion ? 'fade' : 'slide_from_right',
                animationDuration: reduceMotion ? 120 : motion.screen,
              }}>
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="finder" options={{ presentation: 'modal', animation: reduceMotion ? 'fade' : 'slide_from_bottom' }} />
              <Stack.Screen name="mission/[id]" options={{ gestureEnabled: false }} />
              <Stack.Screen name="play/[kind]" options={{ gestureEnabled: false }} />
              <Stack.Screen name="story/[which]" options={{ gestureEnabled: false, animation: 'fade' }} />
            </Stack>
            <UnlockHost />
          </ToastHost>
        </View>
      </View>
    </SafeAreaProvider>
  );
}
