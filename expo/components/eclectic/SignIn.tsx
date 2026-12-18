import * as Haptics from 'expo-haptics';
import { Lock, Mail, ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { useEclecticAuth } from '@/hooks/useEclecticAuth';
import { supabase } from '@/lib/supabase';

type Step = 'email' | 'code' | 'password';

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Size the title to the available width (minus the container's 20px
  // padding on each side) so the whole wording fits on one line.
  const titleFontSize = Math.max(18, Math.min(30, Math.floor((width - 40) / 14.2)));
  const { notice, clearNotice, status } = useEclecticAuth();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const cleanEmail = email.trim().toLowerCase();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const codeValid = /^\d{6,8}$/.test(code);
  const passwordValid = password.length > 0;
  const checking = status === 'checking';

  const sendCode = useCallback(async () => {
    if (!emailValid || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    clearNotice();
    const { error: err } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCode('');
    setStep('code');
    setInfo(`We've emailed a code to ${cleanEmail}.`);
  }, [emailValid, busy, cleanEmail, clearNotice]);

  const verify = useCallback(async () => {
    if (!codeValid || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code, type: 'email' });
    setBusy(false);
    if (err) {
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(err.message);
      return;
    }
    // Membership check happens in the auth provider; reset the form for next time.
    setStep('email');
    setCode('');
  }, [codeValid, busy, cleanEmail, code]);

  const signInWithPassword = useCallback(async () => {
    if (!emailValid || !passwordValid || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    clearNotice();
    const { error: err } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    setBusy(false);
    if (err) {
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError('Email or password not recognised.');
      return;
    }
    // Membership check happens in the auth provider, exactly as for code sign-in.
    setStep('email');
    setPassword('');
    setCode('');
  }, [emailValid, passwordValid, password, busy, cleanEmail, clearNotice]);

  const shownError = error ?? notice;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Sunday Early Risers</Text>
        </View>
        <Text style={[styles.title, { fontSize: titleFontSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          Eclectic Competition 2027
        </Text>
        <Text style={styles.subtitle}>
          Sign in to enter your Sunday rounds and join the SER’s season long Eclectic Competition.
        </Text>

        {shownError ? (
          <View style={styles.errorBox} testID="signin-error">
            <Text style={styles.errorText}>{shownError}</Text>
          </View>
        ) : null}

        {step === 'email' ? (
          <View style={styles.card}>
            <Text style={styles.label}>Your email</Text>
            <View style={styles.inputRow}>
              <Mail size={22} color={Colors.textMuted} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="send"
                onSubmitEditing={sendCode}
                editable={!busy && !checking}
                testID="signin-email"
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, (!emailValid || busy || checking) && styles.btnDisabled]}
              onPress={sendCode}
              disabled={!emailValid || busy || checking}
              activeOpacity={0.85}
              testID="signin-send-code"
            >
              {busy || checking ? (
                <ActivityIndicator color={Colors.darkGreen} />
              ) : (
                <Text style={styles.primaryBtnText}>Send me a code</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : step === 'password' ? (
          <View style={styles.card}>
            <Text style={styles.label}>Your email</Text>
            <View style={styles.inputRow}>
              <Mail size={22} color={Colors.textMuted} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                editable={!busy && !checking}
                testID="signin-password-email"
              />
            </View>
            <Text style={[styles.label, styles.passwordLabel]}>Password</Text>
            <View style={styles.inputRow}>
              <Lock size={22} color={Colors.textMuted} />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Your password"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={signInWithPassword}
                editable={!busy && !checking}
                testID="signin-password"
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, (!emailValid || !passwordValid || busy || checking) && styles.btnDisabled]}
              onPress={signInWithPassword}
              disabled={!emailValid || !passwordValid || busy || checking}
              activeOpacity={0.85}
              testID="signin-password-submit"
            >
              {busy || checking ? (
                <ActivityIndicator color={Colors.darkGreen} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign in</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.lowKeyLinkBtn}
              onPress={() => {
                setStep('email');
                setPassword('');
                setError(null);
                setInfo(null);
              }}
              disabled={busy || checking}
              activeOpacity={0.7}
              testID="signin-to-code"
            >
              <Text style={styles.lowKeyLinkText}>Back</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            {info ? <Text style={styles.info}>{info}</Text> : null}
            <Text style={styles.label}>Enter the code</Text>
            <View style={styles.inputRow}>
              <ShieldCheck size={22} color={Colors.textMuted} />
              <TextInput
                style={[styles.input, styles.codeInput]}
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 8))}
                placeholder="123456"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
                textContentType="oneTimeCode"
                maxLength={8}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={verify}
                editable={!busy}
                testID="signin-code"
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, (!codeValid || busy) && styles.btnDisabled]}
              onPress={verify}
              disabled={!codeValid || busy}
              activeOpacity={0.85}
              testID="signin-verify"
            >
              {busy ? (
                <ActivityIndicator color={Colors.darkGreen} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign in</Text>
              )}
            </TouchableOpacity>
            <View style={styles.linkRow}>
              <TouchableOpacity style={styles.linkBtn} onPress={sendCode} disabled={busy}>
                <Text style={styles.linkText}>Resend code</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => {
                  setStep('email');
                  setError(null);
                  setInfo(null);
                }}
                disabled={busy}
              >
                <Text style={styles.linkText}>Use another email</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {step !== 'password' ? (
          <TouchableOpacity
            style={styles.reviewerLinkBtn}
            onPress={() => {
              setStep('password');
              setError(null);
              setInfo(null);
              clearNotice();
            }}
            disabled={busy || checking}
            activeOpacity={0.7}
            testID="signin-to-password"
            accessibilityRole="link"
            accessibilityLabel="Reviewer sign-in"
          >
            <Text style={styles.reviewerLinkText}>Reviewer sign-in</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.backgroundDark },
  container: { paddingHorizontal: 20, paddingBottom: 40 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.goldDark,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 16,
  },
  badgeText: { color: Colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase' },
  title: { color: Colors.white, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: Colors.textSecondary, fontSize: 17, lineHeight: 24, marginTop: 8, marginBottom: 24 },
  card: {
    backgroundColor: Colors.cardGreen,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: 18,
  },
  label: { color: Colors.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 10 },
  info: { color: Colors.goldLight, fontSize: 15, marginBottom: 14, lineHeight: 21 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.backgroundDark,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: 14,
    minHeight: 58,
  },
  input: { flex: 1, color: Colors.white, fontSize: 19, paddingVertical: 14 },
  codeInput: { fontSize: 28, letterSpacing: 6, fontWeight: '700' },
  primaryBtn: {
    marginTop: 16,
    backgroundColor: Colors.gold,
    borderRadius: 14,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.4 },
  primaryBtnText: { color: Colors.darkGreen, fontSize: 18, fontWeight: '800' },
  passwordLabel: { marginTop: 16 },
  lowKeyLinkBtn: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginTop: 10 },
  lowKeyLinkText: { color: Colors.textSecondary, fontSize: 14, fontWeight: '600' },
  reviewerLinkBtn: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginTop: 24 },
  reviewerLinkText: { color: Colors.textMuted, fontSize: 12, fontWeight: '500' },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  linkBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { color: Colors.gold, fontSize: 16, fontWeight: '600' },
  errorBox: {
    backgroundColor: 'rgba(229,115,115,0.12)',
    borderColor: Colors.error,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  errorText: { color: '#ffb4b4', fontSize: 16, lineHeight: 22, fontWeight: '600' },
});
