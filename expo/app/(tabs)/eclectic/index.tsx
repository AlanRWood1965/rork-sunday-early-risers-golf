import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, FileEdit, LogOut, Pencil, Plus, Shield } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SignIn from '@/components/eclectic/SignIn';
import Colors from '@/constants/colors';
import { useEclecticAuth } from '@/hooks/useEclecticAuth';
import { clearDraft, EclecticDraft, loadDraft, useEclecticFlash } from '@/hooks/useEclecticDraft';
import { LeaderboardRow, useEclecticSettings, useLeaderboard } from '@/services/eclectic';
import { confirmAsync, showMessage } from '@/utils/dialogs';
import { formatLongDate, formatSeasonRange, formatToPar, isBetweenISO, londonTodayISO } from '@/utils/eclectic';

const COUNTBACK_MESSAGE = 'Level on net. Split on countback: back nine, last six, last three, 18th.';

/** A place is shared only when the row directly above or below has the same place value. */
function isSharedPlace(rows: LeaderboardRow[], i: number): boolean {
  const p = rows[i].place;
  return (i > 0 && rows[i - 1].place === p) || (i < rows.length - 1 && rows[i + 1].place === p);
}

function placeLabel(rows: LeaderboardRow[], i: number): string {
  const p = rows[i].place;
  return isSharedPlace(rows, i) ? `=${p}` : `${p}`;
}

export default function EclecticHome() {
  const auth = useEclecticAuth();

  if (auth.status === 'loading' || auth.status === 'checking') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={Colors.gold} size="large" />
        <Text style={styles.centerText}>{auth.status === 'checking' ? 'Checking your entry…' : 'Loading…'}</Text>
      </View>
    );
  }
  if (auth.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Couldn't check your entry</Text>
        {auth.notice ? <Text style={styles.centerText}>{auth.notice}</Text> : null}
        <TouchableOpacity style={styles.retryBtn} onPress={auth.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.ghostBtn} onPress={auth.signOut}>
          <Text style={styles.ghostText}>Sign out</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (auth.status === 'signedOut') return <SignIn />;
  return <Leaderboard />;
}

function Leaderboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId, isAdmin, signOut } = useEclecticAuth();
  const settingsQuery = useEclecticSettings();
  const board = useLeaderboard();
  const flash = useEclecticFlash();
  const [draft, setDraft] = useState<EclecticDraft | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadDraft().then((d) => setDraft(d && d.userId === userId ? d : null));
      // Tabs stay mounted, so refetch on every focus: season dates must reflect
      // eclectic_settings as it currently stands, and the board must be fresh.
      settingsQuery.refetch();
      board.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId])
  );

  useEffect(() => {
    if (!flash.message || flash.roundId) return;
    const t = setTimeout(flash.clear, 6000);
    return () => clearTimeout(t);
  }, [flash.message, flash.roundId, flash.clear]);

  const settings = settingsQuery.data;
  // Plain YYYY-MM-DD string comparison against today's date in Europe/London.
  // No Date objects are parsed from the settings values, so timezones can't shift them.
  const today = londonTodayISO();
  // Competition year comes from season_end (e.g. 2026-12-05 → 2027-09-30 reads "Eclectic 2027").
  const year = settings ? settings.season_end.slice(0, 4) : '2027';
  const seasonOpen = !!settings && isBetweenISO(today, settings.season_start, settings.season_end);
  const seasonOver = !!settings && today > settings.season_end;
  const seasonNotStarted = !!settings && today < settings.season_start;
  const settingsError = settingsQuery.error?.message ?? null;
  const rows = useMemo(() => board.data ?? [], [board.data]);

  const tap = () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const openMyRounds = () => {
    if (!userId) return;
    tap();
    const ownName = rows.find((r) => r.member_id === userId)?.full_name;
    router.push({
      pathname: '/eclectic/player/[memberId]',
      params: ownName ? { memberId: userId, name: ownName } : { memberId: userId },
    });
  };

  const onSignOut = async () => {
    if (await confirmAsync('Sign out?', 'You can sign back in any time with an emailed code.', 'Sign out')) {
      signOut();
    }
  };

  const header = (
    <View>
      <LinearGradient
        colors={[Colors.accent, Colors.darkGreen, Colors.backgroundDark]}
        style={[styles.hero, { paddingTop: insets.top + 12 }]}
      >
        <View style={styles.topRow}>
          {isAdmin ? (
            <TouchableOpacity
              style={styles.pill}
              onPress={() => {
                tap();
                router.push('/eclectic/admin');
              }}
              testID="eclectic-admin"
            >
              <Shield size={16} color={Colors.gold} />
              <Text style={styles.pillText}>Admin</Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}
          <TouchableOpacity style={styles.pill} onPress={onSignOut} testID="eclectic-signout">
            <LogOut size={16} color={Colors.textSecondary} />
            <Text style={[styles.pillText, { color: Colors.textSecondary }]}>Sign out</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.kicker}>SUNDAY EARLY RISERS · KILLERMONT</Text>
        <Text style={styles.title}>Eclectic {year}</Text>
        <Text style={styles.subtitle}>
          {settings ? `${formatSeasonRange(settings.season_start, settings.season_end)} · ` : ''}Net, lowest first
        </Text>


        {/* Season action: depends only on today's date vs eclectic_settings,
            never on whether the leaderboard has rows. Sits directly under the title. */}
        {seasonOpen ? (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.enterBtn}
              activeOpacity={0.85}
              onPress={() => {
                tap();
                router.push('/eclectic/enter');
              }}
              testID="eclectic-enter-round"
            >
              <Plus size={24} color={Colors.darkGreen} strokeWidth={3} />
              <Text style={styles.enterBtnText}>Enter a round</Text>
            </TouchableOpacity>
            {userId ? (
              <TouchableOpacity
                style={styles.myRoundsBtn}
                activeOpacity={0.85}
                onPress={openMyRounds}
                testID="eclectic-my-rounds"
              >
                <FileEdit size={20} color={Colors.gold} />
                <Text style={styles.myRoundsBtnText}>My rounds</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : seasonOver ? (
          <View style={styles.closedBox}>
            <Text style={styles.closedText}>Entries closed. Winner presented 3 December 2027</Text>
          </View>
        ) : seasonNotStarted && settings ? (
          <View style={styles.closedBox}>
            <Text style={styles.closedText}>Entries open {formatLongDate(settings.season_start)}</Text>
          </View>
        ) : settingsQuery.isError ? (
          <View style={styles.errorBox} testID="eclectic-settings-error">
            <Text style={styles.errorTitle}>Couldn't load the season dates</Text>
            <Text style={styles.errorMsg}>{settingsError}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => settingsQuery.refetch()}>
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : settingsQuery.isLoading || !settings ? (
          <View style={styles.closedBox}>
            <Text style={styles.closedText}>Loading season dates…</Text>
          </View>
        ) : null}

        {userId && !seasonOpen ? (
          <TouchableOpacity
            style={styles.myRoundsBtnSolo}
            activeOpacity={0.85}
            onPress={openMyRounds}
            testID="eclectic-my-rounds"
          >
            <FileEdit size={20} color={Colors.gold} />
            <Text style={styles.myRoundsBtnText}>My rounds</Text>
          </TouchableOpacity>
        ) : null}
      </LinearGradient>

      {flash.message ? (
        <View style={styles.flash}>
          <Text style={styles.flashText}>{flash.message}</Text>
          <View style={styles.flashActions}>
            {flash.roundId ? (
              <TouchableOpacity
                style={styles.flashEditBtn}
                activeOpacity={0.85}
                onPress={() => {
                  const roundId = flash.roundId;
                  flash.clear();
                  if (roundId) router.push({ pathname: '/eclectic/enter', params: { roundId } });
                }}
                testID="eclectic-flash-edit-round"
              >
                <Pencil size={16} color={Colors.darkGreen} />
                <Text style={styles.flashEditText}>Edit this round</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.flashDismiss} onPress={flash.clear} activeOpacity={0.85} testID="eclectic-flash-dismiss">
              <Text style={styles.flashDismissText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {draft && seasonOpen ? (
        <View style={styles.draftBox}>
          <View style={styles.draftHead}>
            <FileEdit size={20} color={Colors.gold} />
            <Text style={styles.draftTitle}>Continue your unsaved round?</Text>
          </View>
          <View style={styles.draftActions}>
            <TouchableOpacity
              style={styles.draftContinue}
              onPress={() => {
                tap();
                router.push({ pathname: '/eclectic/enter', params: { draft: '1' } });
              }}
            >
              <Text style={styles.draftContinueText}>Continue</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.draftDiscard}
              onPress={async () => {
                if (await confirmAsync('Discard round?', 'Your unsaved scores will be deleted.', 'Discard', true)) {
                  await clearDraft();
                  setDraft(null);
                }
              }}
            >
              <Text style={styles.draftDiscardText}>Discard</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {rows.length > 0 ? (
        <View style={styles.colHeader}>
          <Text style={[styles.colText, { width: 46 }]}>POS</Text>
          <Text style={[styles.colText, { flex: 1 }]}>PLAYER</Text>
          <Text style={[styles.colText, { width: 104, textAlign: 'right' }]}>NET</Text>
          <Text style={[styles.colText, { width: 52, textAlign: 'right' }]}>PAR</Text>
          <View style={{ width: 22 }} />
        </View>
      ) : null}
    </View>
  );

  const renderItem = ({ item, index }: { item: LeaderboardRow; index: number }) => {
    const mine = item.member_id === userId;
    const toPar = item.net_to_par;
    const sharedPlace = isSharedPlace(rows, index);
    const showCountback = !!item.decided_on_countback && !sharedPlace;
    return (
      <TouchableOpacity
        style={[styles.row, mine && styles.rowMine]}
        activeOpacity={0.75}
        onPress={() => {
          tap();
          router.push({
            pathname: '/eclectic/player/[memberId]',
            params: { memberId: item.member_id, name: item.full_name },
          });
        }}
        testID={`leaderboard-row-${index}`}
      >
        <Text style={[styles.place, index === 0 && item.holes_completed >= 18 && styles.placeLeader]}>
          {placeLabel(rows, index)}
        </Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, mine && { color: Colors.goldLight }]} numberOfLines={1}>
            {item.full_name}
            {mine ? '  (you)' : ''}
          </Text>
          <View style={styles.metaRow}>
            <Text style={styles.meta}>
              {item.rounds_played} {item.rounds_played === 1 ? 'round' : 'rounds'}
            </Text>
            {item.holes_completed < 18 ? (
              <View style={styles.holesTag}>
                <Text style={styles.holesTagText}>{item.holes_completed}/18 holes</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={styles.netCol}>
          <Text style={styles.netTotal}>{item.net_total ?? '–'}</Text>
          {showCountback ? (
            <TouchableOpacity
              style={styles.countbackTag}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              activeOpacity={0.7}
              onPress={(e) => {
                e?.stopPropagation?.();
                tap();
                showMessage('Countback', COUNTBACK_MESSAGE);
              }}
              testID={`leaderboard-countback-${index}`}
              accessibilityRole="button"
              accessibilityLabel="Countback explanation"
            >
              <Text style={styles.countbackText}>c/b</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.countbackSpacer} />
          )}
        </View>
        <Text
          style={[
            styles.toPar,
            toPar !== null && toPar < 0 && { color: Colors.success },
            toPar !== null && toPar > 0 && { color: Colors.textSecondary },
          ]}
        >
          {formatToPar(toPar)}
        </Text>
        <ChevronRight size={18} color={Colors.textMuted} />
      </TouchableOpacity>
    );
  };

  const empty = board.isLoading ? (
    <View style={styles.empty}>
      <ActivityIndicator color={Colors.gold} />
      <Text style={styles.emptyText}>Loading leaderboard…</Text>
    </View>
  ) : board.isError ? (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>Couldn't load the leaderboard</Text>
      <Text style={styles.emptyText}>{board.error?.message}</Text>
      <TouchableOpacity style={styles.retryBtn} onPress={() => board.refetch()}>
        <Text style={styles.retryText}>Try again</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>No rounds yet</Text>
      <Text style={styles.emptyText}>Be the first to post a score.</Text>
      {seasonNotStarted && settings ? (
        <Text style={styles.emptyText}>The competition starts {formatLongDate(settings.season_start)}.</Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.member_id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={board.isRefetching}
            onRefresh={() => {
              board.refetch();
              settingsQuery.refetch();
            }}
            tintColor={Colors.gold}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.backgroundDark },
  center: {
    flex: 1,
    backgroundColor: Colors.backgroundDark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerText: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center' },
  hero: { paddingHorizontal: 20, paddingBottom: 22 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(201,165,78,0.35)',
  },
  pillText: { color: Colors.gold, fontSize: 14, fontWeight: '700' },
  kicker: { color: Colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1.6 },
  title: { color: Colors.white, fontSize: 42, fontWeight: '800', letterSpacing: -0.8, marginTop: 4 },
  subtitle: { color: Colors.textSecondary, fontSize: 16, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  enterBtn: {
    flex: 1,
    backgroundColor: Colors.gold,
    borderRadius: 16,
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: Colors.gold,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  enterBtnText: { color: Colors.darkGreen, fontSize: 20, fontWeight: '800' },
  myRoundsBtn: {
    minHeight: 62,
    paddingHorizontal: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.goldDark,
    backgroundColor: 'rgba(0,0,0,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  myRoundsBtnSolo: {
    marginTop: 12,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.goldDark,
    backgroundColor: 'rgba(0,0,0,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  myRoundsBtnText: { color: Colors.gold, fontSize: 17, fontWeight: '800' },
  closedBox: {
    marginTop: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: 'rgba(0,0,0,0.3)',
    padding: 16,
  },
  closedText: { color: Colors.goldLight, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  errorBox: {
    marginTop: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.error,
    backgroundColor: 'rgba(229,115,115,0.12)',
    padding: 16,
    gap: 8,
  },
  errorTitle: { color: '#ffb4b4', fontSize: 17, fontWeight: '800' },
  errorMsg: { color: Colors.white, fontSize: 15, lineHeight: 21 },
  flash: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: 'rgba(76,175,80,0.15)',
    borderColor: Colors.success,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  flashText: { color: '#b9f0bb', fontSize: 16, fontWeight: '700' },
  flashActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  flashEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: Colors.gold,
    justifyContent: 'center',
  },
  flashEditText: { color: Colors.darkGreen, fontSize: 15, fontWeight: '800' },
  flashDismiss: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  flashDismissText: { color: '#b9f0bb', fontSize: 15, fontWeight: '700' },
  draftBox: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.goldDark,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  draftTitle: { color: Colors.white, fontSize: 17, fontWeight: '700' },
  draftActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  draftContinue: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftContinueText: { color: Colors.darkGreen, fontSize: 16, fontWeight: '800' },
  draftDiscard: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftDiscardText: { color: Colors.textSecondary, fontSize: 16, fontWeight: '700' },
  colHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  colText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  rowMine: {
    backgroundColor: 'rgba(201,165,78,0.12)',
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
    paddingLeft: 12,
  },
  place: { width: 46, color: Colors.textPrimary, fontSize: 20, fontWeight: '800' },
  placeLeader: { color: Colors.gold },
  name: { color: Colors.white, fontSize: 18, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  meta: { color: Colors.textSecondary, fontSize: 14 },
  holesTag: { borderRadius: 8, backgroundColor: Colors.divider, paddingHorizontal: 7, paddingVertical: 2 },
  holesTagText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  netCol: { width: 104, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  netTotal: { minWidth: 52, textAlign: 'right', color: Colors.white, fontSize: 24, fontWeight: '800' },
  countbackTag: {
    width: 40,
    minHeight: 28,
    marginLeft: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countbackText: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  countbackSpacer: { width: 40, marginLeft: 6 },
  toPar: { width: 52, textAlign: 'right', color: Colors.textPrimary, fontSize: 18, fontWeight: '700', marginRight: 4 },
  empty: { alignItems: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: Colors.white, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyText: { color: Colors.textSecondary, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  retryBtn: {
    marginTop: 8,
    backgroundColor: Colors.gold,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  retryText: { color: Colors.darkGreen, fontSize: 16, fontWeight: '800' },
  ghostBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  ghostText: { color: Colors.textSecondary, fontSize: 16, fontWeight: '600' },
});
