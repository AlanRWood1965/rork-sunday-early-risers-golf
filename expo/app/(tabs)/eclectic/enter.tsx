import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CalendarDays, Check, ChevronDown, FileEdit, Minus, Plus, X } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { useEclecticAuth } from '@/hooks/useEclecticAuth';
import { clearDraft, EclecticDraft, loadDraft, saveDraft, useEclecticFlash } from '@/hooks/useEclecticDraft';
import { CourseHole, eclecticKeys, submitRound, useAllowancePct, useEclecticConfig, useLastCourseHandicap } from '@/services/eclectic';
import { confirmAsync } from '@/utils/dialogs';
import {
  allowanceHelpText,
  clamp,
  formatRoundDate,
  isOfflineError,
  lastSundayOnOrBefore,
  MAX_GROSS,
  MAX_HANDICAP,
  MIN_GROSS,
  MIN_HANDICAP,
  roundShots,
  selectableSundays,
  shotsOnHole,
  londonTodayISO,
} from '@/utils/eclectic';

const SUBMITTED_MESSAGE = 'Round submitted';
const SUBMIT_CONFIRM_MESSAGE =
  "Once submitted it's locked. If you spot a mistake later, ask Alan to void it and you can enter it again.";

const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** e.g. "Sunday 6 December 2026" (from a plain YYYY-MM-DD string, no timezone shift). */
function formatFullRoundDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d));
  return `${DAYS_FULL[date.getUTCDay()]} ${d} ${MONTHS_FULL[m - 1]} ${y}`;
}
const OFFLINE_MESSAGE = 'No signal. Your round is saved on this phone. Tap Submit again when you’re back online.';

function parseHandicap(s: string): number | null {
  if (!/^-?\d{1,2}$/.test(s.trim())) return null;
  const n = parseInt(s.trim(), 10);
  if (n < MIN_HANDICAP || n > MAX_HANDICAP) return null;
  return n;
}

function tick() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

export default function EnterRoundScreen() {
  const params = useLocalSearchParams<{ draft?: string }>();
  const resumeDraft = params.draft === '1';
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const flash = useEclecticFlash();
  const { userId } = useEclecticAuth();
  const config = useEclecticConfig();
  const lastCH = useLastCourseHandicap();
  // Display-only allowance percentage, shown in help text. Not used for shots:
  // the per-round shot count below still comes from settings via roundShots().
  const allowancePctQuery = useAllowancePct();

  const holes: CourseHole[] = useMemo(
    () => [...(config.data?.holes ?? [])].sort((a, b) => a.hole - b.hole),
    [config.data]
  );
  const settings = config.data?.settings;
  const allowance = settings?.allowance_pct ?? 0.5;
  const today = londonTodayISO();

  const closedDates = useMemo(() => new Set(settings?.closed_dates ?? []), [settings]);
  // Sundays that can actually be picked: season Sundays up to today, minus any
  // the course is closed (eclectic_settings.closed_dates).
  const sundays = useMemo(() => {
    if (!settings) return [];
    return selectableSundays(settings.season_start, settings.season_end, today, closedDates);
  }, [settings, today, closedDates]);
  // Every season Sunday up to today, including closed ones, for showing them
  // greyed out in the picker.
  const allSundays = useMemo(() => {
    if (!settings) return [];
    return selectableSundays(settings.season_start, settings.season_end, today);
  }, [settings, today]);

  const [ready, setReady] = useState(false);
  const [playedOn, setPlayedOn] = useState('');
  const [handicap, setHandicap] = useState('');
  const [gross, setGross] = useState<number[]>([]);
  const [wg, setWg] = useState<boolean[]>([]);
  const [dirty, setDirty] = useState(false);
  const [draftOffer, setDraftOffer] = useState<EclecticDraft | null>(null);
  const [step, setStep] = useState<'form' | 'review'>('form');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const initRef = useRef(false);

  const applyDraft = useCallback((d: EclecticDraft) => {
    // A saved draft may point at a Sunday that has since been marked closed;
    // never restore a closed date as the selected round date.
    setPlayedOn(closedDates.has(d.playedOn) ? sundays[0] ?? '' : d.playedOn);
    setHandicap(d.handicap);
    setGross(d.gross);
    setWg(d.winterGreen);
    setDirty(true);
    setDraftOffer(null);
  }, [closedDates, sundays]);

  // Initialise once config and the last handicap are available.
  useEffect(() => {
    if (initRef.current || !settings || !holes.length || !userId) return;
    if (lastCH.isLoading) return;
    initRef.current = true;

    const pars = holes.map((h) => h.par);
    const latest = lastSundayOnOrBefore(today);
    setPlayedOn(sundays.includes(latest) ? latest : sundays[0] ?? '');
    setHandicap(lastCH.data !== null && lastCH.data !== undefined ? String(lastCH.data) : '');
    setGross(pars);
    setWg(pars.map(() => false));

    loadDraft().then((d) => {
      if (d && d.userId === userId && !d.roundId && d.gross.length === holes.length) {
        if (resumeDraft) applyDraft(d);
        else setDraftOffer(d);
      }
      setReady(true);
    });
  }, [settings, holes, userId, lastCH.isLoading, lastCH.data, sundays, today, resumeDraft, applyDraft]);

  // Save the form as the user goes.
  useEffect(() => {
    if (!ready || !dirty || !userId) return;
    const t = setTimeout(() => {
      saveDraft({ userId, roundId: null, playedOn, handicap, gross, winterGreen: wg, savedAt: Date.now() });
    }, 250);
    return () => clearTimeout(t);
  }, [ready, dirty, userId, playedOn, handicap, gross, wg]);

  const ch = parseHandicap(handicap);
  const shots = ch === null ? null : roundShots(ch, allowance);

  const perHole = useMemo(
    () =>
      holes.map((h, i) => {
        const s = shots === null ? 0 : shotsOnHole(shots, h.stroke_index);
        const blank = wg[i] ?? false;
        const g = gross[i] ?? h.par;
        return { hole: h, shots: s, blank, gross: g, net: blank ? null : g - s };
      }),
    [holes, shots, wg, gross]
  );

  const scored = perHole.filter((p) => !p.blank);
  const grossTotal = scored.reduce((a, p) => a + p.gross, 0);
  const netTotal = scored.reduce((a, p) => a + (p.net ?? 0), 0);
  const canReview = scored.length > 0 && ch !== null && !!playedOn;

  const setHoleGross = useCallback((i: number, delta: number) => {
    setGross((prev) => {
      const next = [...prev];
      next[i] = clamp((next[i] ?? 4) + delta, MIN_GROSS, MAX_GROSS);
      return next;
    });
    setDirty(true);
    tick();
  }, []);

  const toggleWg = useCallback((i: number) => {
    setWg((prev) => {
      const next = [...prev];
      next[i] = !next[i];
      return next;
    });
    setDirty(true);
    tick();
  }, []);

  const stepHandicap = (delta: number) => {
    const base = ch ?? 0;
    setHandicap(String(clamp(base + delta, MIN_HANDICAP, MAX_HANDICAP)));
    setDirty(true);
    tick();
  };

  const submit = async () => {
    if (!canReview || ch === null || submitting) return;
    const confirmed = await confirmAsync('Submit this round?', SUBMIT_CONFIRM_MESSAGE, 'Submit round', false, 'Go back');
    if (!confirmed) return;
    setSubmitting(true);
    setSubmitError(null);
    const payload = perHole.map((p) => (p.blank ? null : p.gross));
    try {
      await submitRound(playedOn, ch, payload);
      await clearDraft();
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await queryClient.invalidateQueries({ queryKey: eclecticKeys.all, predicate: (q) => q.queryKey[1] !== 'config' });
      flash.show(SUBMITTED_MESSAGE);
      router.dismissTo('/eclectic');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      if (isOfflineError(msg) && userId) {
        await saveDraft({ userId, roundId: null, playedOn, handicap, gross, winterGreen: wg, savedAt: Date.now() });
        setSubmitError(OFFLINE_MESSAGE);
      } else {
        setSubmitError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ---- Guard states ----
  const loading = config.isLoading || lastCH.isLoading || (!ready && !config.isError);
  if (config.isError) {
    return <Centered title="Couldn't load the course" text={config.error?.message} />;
  }
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={Colors.gold} size="large" />
      </View>
    );
  }
  if (settings && (today < settings.season_start || today > settings.season_end)) {
    return <Centered title="Entries are closed" text="Rounds can only be entered during the season." />;
  }
  if (!sundays.length) {
    return <Centered title="No Sundays to choose yet" text="Rounds can be entered from the first Sunday of the season." />;
  }

  const title = step === 'review' ? 'Review round' : 'Enter a round';

  // ---- Review ----
  if (step === 'review') {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title }} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
          <Text style={styles.reviewDate}>{formatFullRoundDate(playedOn)}</Text>
          <Text style={styles.reviewMeta}>
            Course handicap: {ch} · Shots this round: {shots}
          </Text>
          <Text style={styles.reviewLockNote}>Check it carefully — once submitted, a round is locked.</Text>
          <View style={styles.reviewTable}>
            <View style={[styles.reviewRow, styles.reviewHeadRow]}>
              <Text style={[styles.reviewHead, styles.rcHole]}>Hole</Text>
              <Text style={[styles.reviewHead, styles.rcNum]}>Par</Text>
              <Text style={[styles.reviewHead, styles.rcNum]}>SI</Text>
              <Text style={[styles.reviewHead, styles.rcNum]}>Gross</Text>
              <Text style={[styles.reviewHead, styles.rcNum]}>Shots</Text>
              <Text style={[styles.reviewHead, styles.rcNum]}>Net</Text>
            </View>
            {perHole.map((p) => (
              <View key={p.hole.hole} style={styles.reviewRow}>
                <Text style={[styles.reviewCell, styles.rcHole]}>{p.hole.hole}</Text>
                <Text style={[styles.reviewCellMuted, styles.rcNum]}>{p.hole.par}</Text>
                <Text style={[styles.reviewCellMuted, styles.rcNum]}>{p.hole.stroke_index}</Text>
                <Text style={[styles.reviewCell, styles.rcNum, p.blank && { color: Colors.gold }]}>{p.blank ? '–' : p.gross}</Text>
                <Text style={[styles.reviewCellMuted, styles.rcNum]}>{p.blank ? '–' : p.shots}</Text>
                <Text
                  style={[
                    styles.reviewCell,
                    styles.rcNum,
                    styles.reviewNet,
                    p.net !== null && p.net < p.hole.par && { color: Colors.success },
                    p.blank && { color: Colors.gold },
                  ]}
                >
                  {p.blank ? '–' : p.net}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.reviewTotals}>
            <SummaryItem label="Holes played" value={String(scored.length)} />
            <SummaryItem label="Gross total" value={String(grossTotal)} />
            <SummaryItem label="Net total" value={String(netTotal)} />
          </View>
          {submitError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{submitError}</Text>
            </View>
          ) : null}
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: 12 + (Platform.OS === 'web' ? 0 : 0) }]}>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => setStep('form')}
            disabled={submitting}
            testID="round-back-to-edit"
          >
            <Text style={styles.secondaryText}>Back to edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primaryBtn, { flex: 1 }, submitting && styles.btnDisabled]}
            onPress={submit}
            disabled={submitting}
            testID="round-submit"
          >
            {submitting ? (
              <ActivityIndicator color={Colors.darkGreen} />
            ) : (
              <>
                <Check size={22} color={Colors.darkGreen} strokeWidth={3} />
                <Text style={styles.primaryText}>Submit round</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ---- Form ----
  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <Stack.Screen options={{ title }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {draftOffer ? (
          <View style={styles.draftBox}>
            <View style={styles.draftHead}>
              <FileEdit size={20} color={Colors.gold} />
              <Text style={styles.draftTitle}>Continue your unsaved round?</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1, minHeight: 48 }]} onPress={() => applyDraft(draftOffer)}>
                <Text style={styles.primaryText}>Continue</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={async () => {
                  await clearDraft();
                  setDraftOffer(null);
                }}
              >
                <Text style={styles.secondaryText}>Start fresh</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <Text style={styles.label}>Date</Text>
        <TouchableOpacity style={styles.dateBtn} onPress={() => setPickerOpen(true)} testID="round-date">
          <CalendarDays size={22} color={Colors.gold} />
          <Text style={styles.dateText}>{playedOn ? formatRoundDate(playedOn) : 'Choose a Sunday'}</Text>
          <ChevronDown size={20} color={Colors.textMuted} />
        </TouchableOpacity>
        <Text style={styles.note}>Sunday morning rounds only</Text>

        <Text style={[styles.label, { marginTop: 20 }]}>Course handicap</Text>
        <View style={styles.chRow}>
          <StepBtn onPress={() => stepHandicap(-1)} disabled={ch !== null && ch <= MIN_HANDICAP} icon="minus" />
          <TextInput
            style={[styles.chInput, ch === null && handicap !== '' && { borderColor: Colors.error }]}
            value={handicap}
            onChangeText={(t) => {
              setHandicap(t.replace(/[^\d-]/g, '').slice(0, 3));
              setDirty(true);
            }}
            placeholder="–"
            placeholderTextColor={Colors.textMuted}
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
            maxLength={3}
            selectTextOnFocus
            testID="round-handicap"
          />
          <StepBtn onPress={() => stepHandicap(1)} disabled={ch !== null && ch >= MAX_HANDICAP} icon="plus" />
        </View>
        <Text style={styles.note}>
          Enter your course handicap for today. {allowanceHelpText(allowancePctQuery.data)}
        </Text>
        {ch === null && handicap !== '' ? (
          <Text style={[styles.note, { color: Colors.error }]}>Use a whole number from −5 to 60.</Text>
        ) : null}
        <View style={styles.shotsBox}>
          <Text style={styles.shotsLabel}>Shots this round:</Text>
          <Text style={styles.shotsValue}>{shots ?? '–'}</Text>
        </View>

        <View style={styles.wgHint}>
          <Text style={styles.wgHintText}>
            Tap Skip for any hole you didn’t play to the main green (e.g. a winter green). Skipped holes don’t count.
          </Text>
        </View>

        {perHole.map((p, i) => (
          <HoleRow
            key={p.hole.hole}
            index={i}
            hole={p.hole}
            gross={p.gross}
            net={p.net}
            shots={p.shots}
            blank={p.blank}
            onStep={setHoleGross}
            onToggleWg={toggleWg}
          />
        ))}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom > 0 ? 12 : 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.footerHoles}>{scored.length} holes</Text>
          <Text style={styles.footerTotals}>
            Gross {scored.length ? grossTotal : '–'} · Net{' '}
            <Text style={{ color: Colors.gold }}>{scored.length && shots !== null ? netTotal : '–'}</Text>
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, { paddingHorizontal: 28 }, !canReview && styles.btnDisabled]}
          onPress={() => {
            setSubmitError(null);
            setStep('review');
          }}
          disabled={!canReview}
          testID="round-review"
        >
          <Text style={styles.primaryText}>Review</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Choose a Sunday</Text>
            <TouchableOpacity style={styles.sheetClose} onPress={() => setPickerOpen(false)}>
              <X size={22} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 420 }}>
            {allSundays.map((d) => {
              const closed = closedDates.has(d);
              return (
                <TouchableOpacity
                  key={d}
                  disabled={closed}
                  style={[styles.sheetRow, d === playedOn && styles.sheetRowActive, closed && styles.sheetRowClosed]}
                  onPress={() => {
                    setPlayedOn(d);
                    setDirty(true);
                    setPickerOpen(false);
                    tick();
                  }}
                >
                  <Text
                    style={[
                      styles.sheetRowText,
                      d === playedOn && { color: Colors.gold },
                      closed && { color: Colors.textMuted },
                    ]}
                  >
                    {formatRoundDate(d)}
                  </Text>
                  {closed ? (
                    <Text style={styles.closedTag}>Course closed</Text>
                  ) : d === today ? (
                    <Text style={styles.todayTag}>Today</Text>
                  ) : null}
                  {!closed && d === playedOn ? <Check size={20} color={Colors.gold} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Centered({ title, text }: { title: string; text?: string }) {
  return (
    <View style={styles.center}>
      <Text style={styles.centerTitle}>{title}</Text>
      {text ? <Text style={styles.centerText}>{text}</Text> : null}
    </View>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function StepBtn({ onPress, disabled, icon }: { onPress: () => void; disabled?: boolean; icon: 'plus' | 'minus' }) {
  const Icon = icon === 'plus' ? Plus : Minus;
  return (
    <TouchableOpacity
      style={[styles.stepBtn, disabled && styles.btnDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
      hitSlop={4}
    >
      <Icon size={26} color={Colors.white} strokeWidth={3} />
    </TouchableOpacity>
  );
}

interface HoleRowProps {
  index: number;
  hole: CourseHole;
  gross: number;
  net: number | null;
  shots: number;
  blank: boolean;
  onStep: (i: number, delta: number) => void;
  onToggleWg: (i: number) => void;
}

const HoleRow = memo(function HoleRow({ index, hole, gross, net, shots, blank, onStep, onToggleWg }: HoleRowProps) {
  const dots = Math.abs(shots);
  return (
    <View style={[styles.holeRow, blank && styles.holeRowBlank]}>
      <View style={styles.holeInfo}>
        <Text style={styles.holeNum}>{hole.hole}</Text>
        <Text style={styles.holeMeta}>
          Par {hole.par} · SI {hole.stroke_index}
        </Text>
        <View style={styles.dotsRow}>
          {Array.from({ length: Math.min(dots, 4) }).map((_, k) => (
            <View key={k} style={[styles.dot, shots < 0 && styles.dotGiven]} />
          ))}
        </View>
      </View>

      <TouchableOpacity
        style={[styles.wgBtn, blank && styles.wgBtnOn]}
        onPress={() => onToggleWg(index)}
        testID={`hole-skip-${hole.hole}`}
      >
        <Text style={[styles.wgText, blank && styles.wgTextOn]}>Skip</Text>
      </TouchableOpacity>

      <View style={[styles.stepper, blank && { opacity: 0.3 }]}>
        <TouchableOpacity
          style={styles.holeStep}
          onPress={() => onStep(index, -1)}
          disabled={blank || gross <= MIN_GROSS}
          testID={`hole-minus-${hole.hole}`}
        >
          <Minus size={22} color={Colors.white} strokeWidth={3} />
        </TouchableOpacity>
        <Text style={styles.holeValue}>{gross}</Text>
        <TouchableOpacity
          style={styles.holeStep}
          onPress={() => onStep(index, 1)}
          disabled={blank || gross >= MAX_GROSS}
          testID={`hole-plus-${hole.hole}`}
        >
          <Plus size={22} color={Colors.white} strokeWidth={3} />
        </TouchableOpacity>
      </View>

      <View style={styles.netCol}>
        <Text style={styles.netLabel}>NET</Text>
        <Text
          style={[
            styles.netValue,
            net !== null && net < hole.par && { color: Colors.success },
            net !== null && net > hole.par && { color: Colors.textSecondary },
            net === null && { color: Colors.textMuted },
          ]}
        >
          {net ?? '–'}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.backgroundDark },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
    backgroundColor: Colors.backgroundDark,
  },
  centerTitle: { color: Colors.white, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  centerText: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center' },
  label: { color: Colors.textPrimary, fontSize: 15, fontWeight: '800', letterSpacing: 0.3, marginBottom: 8 },
  note: { color: Colors.textSecondary, fontSize: 14, marginTop: 8, lineHeight: 20 },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: Colors.cardGreen,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  dateText: { flex: 1, color: Colors.white, fontSize: 19, fontWeight: '700' },
  chRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: {
    width: 58,
    height: 58,
    borderRadius: 14,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chInput: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    backgroundColor: Colors.cardGreen,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    color: Colors.white,
    fontSize: 30,
    fontWeight: '800',
    textAlign: 'center',
  },
  shotsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(201,165,78,0.12)',
    borderWidth: 1,
    borderColor: Colors.goldDark,
  },
  shotsLabel: { color: Colors.goldLight, fontSize: 17, fontWeight: '700' },
  shotsValue: { color: Colors.gold, fontSize: 30, fontWeight: '800' },
  wgHint: { marginTop: 22, marginBottom: 10 },
  wgHintText: { color: Colors.textSecondary, fontSize: 15, lineHeight: 21 },
  holeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.cardGreen,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  holeRowBlank: { backgroundColor: Colors.backgroundCard, borderStyle: 'dashed' },
  holeInfo: { width: 74 },
  holeNum: { color: Colors.gold, fontSize: 24, fontWeight: '800' },
  holeMeta: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600' },
  dotsRow: { flexDirection: 'row', gap: 3, marginTop: 4, minHeight: 7 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.gold },
  dotGiven: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.error },
  wgBtn: {
    width: 56,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wgBtnOn: { backgroundColor: Colors.goldDark, borderColor: Colors.gold },
  wgText: { color: Colors.textMuted, fontSize: 14, fontWeight: '800' },
  wgTextOn: { color: Colors.darkGreen },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  holeStep: {
    width: 48,
    height: 52,
    borderRadius: 12,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeValue: { color: Colors.white, fontSize: 28, fontWeight: '800', minWidth: 36, textAlign: 'center' },
  netCol: { width: 40, alignItems: 'center' },
  netLabel: { color: Colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  netValue: { color: Colors.white, fontSize: 22, fontWeight: '800' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: Colors.darkGreen,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  footerHoles: { color: Colors.textSecondary, fontSize: 14, fontWeight: '700' },
  footerTotals: { color: Colors.white, fontSize: 19, fontWeight: '800', marginTop: 2 },
  primaryBtn: {
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
  },
  primaryText: { color: Colors.darkGreen, fontSize: 18, fontWeight: '800' },
  secondaryBtn: {
    minHeight: 56,
    paddingHorizontal: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: Colors.textSecondary, fontSize: 17, fontWeight: '700' },
  btnDisabled: { opacity: 0.35 },
  draftBox: {
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.goldDark,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
  },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  draftTitle: { color: Colors.white, fontSize: 17, fontWeight: '700' },
  reviewDate: { color: Colors.white, fontSize: 24, fontWeight: '800', marginBottom: 4 },
  reviewMeta: { color: Colors.goldLight, fontSize: 17, fontWeight: '700' },
  reviewLockNote: { color: Colors.textSecondary, fontSize: 15, marginTop: 8, marginBottom: 14, lineHeight: 21 },
  reviewTotals: { flexDirection: 'row', gap: 8, marginTop: 12 },
  summary: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  summaryItem: {
    flex: 1,
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  summaryLabel: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  summaryValue: { color: Colors.white, fontSize: 18, fontWeight: '800', marginTop: 4 },
  reviewTable: {
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  reviewHeadRow: { backgroundColor: Colors.darkGreen },
  reviewHead: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  reviewCell: { color: Colors.white, fontSize: 18, fontWeight: '700' },
  reviewCellMuted: { color: Colors.textMuted, fontSize: 16 },
  reviewNet: { fontWeight: '800' },
  reviewTotalRow: { backgroundColor: Colors.darkGreen, borderBottomWidth: 0, minHeight: 50 },
  reviewTotal: { color: Colors.white, fontSize: 18, fontWeight: '800' },
  rcHole: { flex: 1 },
  rcNum: { width: 44, textAlign: 'right' },
  errorBox: {
    marginTop: 14,
    backgroundColor: 'rgba(229,115,115,0.12)',
    borderColor: Colors.error,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  errorText: { color: '#ffb4b4', fontSize: 16, lineHeight: 22, fontWeight: '600' },
  modalBackdrop: { flex: 1, backgroundColor: Colors.overlay },
  sheet: {
    backgroundColor: Colors.darkGreen,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  sheetTitle: { color: Colors.white, fontSize: 20, fontWeight: '800' },
  sheetClose: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  sheetRowActive: { backgroundColor: 'rgba(201,165,78,0.12)' },
  sheetRowClosed: { opacity: 0.55 },
  sheetRowText: { flex: 1, color: Colors.white, fontSize: 18, fontWeight: '600' },
  todayTag: { color: Colors.gold, fontSize: 13, fontWeight: '800' },
  closedTag: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
});
