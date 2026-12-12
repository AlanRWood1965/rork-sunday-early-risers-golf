import { Stack } from 'expo-router';
import React from 'react';
import Colors from '@/constants/colors';

export default function EclecticLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.darkGreen },
        headerTintColor: Colors.white,
        headerTitleStyle: { fontWeight: '700' as const },
        headerBackTitle: 'Back',
        contentStyle: { backgroundColor: Colors.backgroundDark },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="player/[memberId]" options={{ title: 'Player' }} />
      <Stack.Screen name="enter" options={{ title: 'Enter a round' }} />
      <Stack.Screen name="admin" options={{ title: 'Admin' }} />
    </Stack>
  );
}
