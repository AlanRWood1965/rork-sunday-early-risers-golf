import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

if (__DEV__ && (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY)) {
  console.log('supabase_config_missing url=' + Boolean(SUPABASE_URL) + ' key=' + Boolean(SUPABASE_PUBLISHABLE_KEY));
}

// On web during static rendering there is no window, so AsyncStorage can't be used there.
const canUseStorage = Platform.OS !== 'web' || typeof window !== 'undefined';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: canUseStorage ? AsyncStorage : undefined,
    persistSession: canUseStorage,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Only refresh tokens while the app is in the foreground (Supabase's recommended setup for React Native).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
