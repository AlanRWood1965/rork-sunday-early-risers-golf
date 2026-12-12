import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import Colors from '@/constants/colors';
import { BookedEventsProvider } from '@/hooks/useBookedEvents';
import { EclecticAuthProvider } from '@/hooks/useEclecticAuth';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Back',
        headerStyle: { backgroundColor: Colors.darkGreen },
        headerTintColor: Colors.white,
        contentStyle: { backgroundColor: Colors.backgroundDark },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BookedEventsProvider>
        <EclecticAuthProvider>
          <GestureHandlerRootView>
            <StatusBar style="light" />
            <RootLayoutNav />
          </GestureHandlerRootView>
        </EclecticAuthProvider>
      </BookedEventsProvider>
    </QueryClientProvider>
  );
}
