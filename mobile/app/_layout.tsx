import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_900Black,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '../stores/authStore';
import { Colors } from '../lib/constants';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { initialize, isInitialized, session } = useAuthStore();
  const segments = useSegments();

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_900Black,
  });

  useEffect(() => {
    initialize();

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const screen = response.notification.request.content.data?.screen;
      if (screen === 'outfits') {
        router.push('/(tabs)/outfits');
      }
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (fontsLoaded && isInitialized) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;

    const inAuthGroup = segments[0] === '(auth)';

    if (session && inAuthGroup) {
      router.replace('/(tabs)/wardrobe');
    } else if (!session && !inAuthGroup) {
      router.replace('/(auth)/onboarding');
    }
  }, [session, isInitialized, segments]);

  if (!fontsLoaded || !isInitialized) {
    return null; // Show splash screen
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: Colors.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="item/[id]"
            options={{
              headerShown: true,
              headerStyle: { backgroundColor: Colors.bgCard },
              headerTintColor: Colors.textPrimary,
              headerTitle: 'Item Details',
              headerBackTitle: 'Wardrobe',
            }}
          />
          <Stack.Screen
            name="builder"
            options={{
              presentation: 'modal',
              headerShown: true,
              headerStyle: { backgroundColor: Colors.bgCard },
              headerTintColor: Colors.textPrimary,
              headerTitle: 'Build Outfit',
            }}
          />
          <Stack.Screen
            name="history"
            options={{
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="preferences"
            options={{
              headerShown: false,
            }}
          />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
