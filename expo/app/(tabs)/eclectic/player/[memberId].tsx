import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChevronDown, ChevronUp, Lock, Pencil, Trash2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Colors from '@/constants/colors';
import { useEclecticAuth } from '@/hooks/useEclecticAuth';
import {
  CardRow,
  deleteRound,
  eclecticKeys,
  MemberRound,
  useCard,
  useEclecticConfig,
  useLeaderboard,
  useMemberRounds,
} from '@/services/eclectic';
import { confirmAsync, showMessage } from '@/utils/dialogs';
import { formatRoundDate, formatToPar } from '@/utils/eclectic';

function netColour(net: number | null, par: number): string {
  if (net === null) return Colors.textMuted;
  if (net < par) return Colors.success;
  if (net > par) return Colors.textMuted;
  return Colors.white;
}

function sum(rows: CardRow[]): number | null {
  const scored = rows.filter((r) => r.best_net !== null);
  if (!scored.length) return null;
  return scored.reduce((a, r) => a + (r.best_net ?? 0), 0);
}

export default function PlayerScreen() {
  const { memberId, name } = useLocalSearchParams<{ memberId: string; name?: string }>();
  const id = String(memberId ?? '');
  const { userId } = useEclecticAuth();
  const card = useCard(id);
  const rounds = useMemberRounds(id);
  const board = useLeaderboard();
  const config = useEclecticConfig();
  const isOwn = id === userId;

  const row = board.data?.find((r) => r.member_id === id);
  const displayName = row?.full_name ?? name ?? 'Player';

  const cardRows = useMemo<CardRow[]>(() => {
    if (card.data && card.data.length) return card.data;
    // Fall back to the cached course so the grid still draws.
    return (config.data?.holes ?? []).map((h) => ({ ...h, best_net: null, achieved_on: null }));
  }, [card.data, config.data]);

  const front = cardRows.filter((r) => r.hole <= 9);
  const back = cardRows.filter((r) => r.hole >= 10);
  const holesScored = cardRows.filter((r) => r.best_net !== null).length;
  const total = sum(cardRows);
  const parScored = cardRows.filter((r) => r.best_net !== null).reduce((a, r) => a + r.par, 0);
  const toPar = total === null ? null : total - parScored;

  const refreshing = card.isRefetching || rounds.isRefetching;

  return (
    <>
      <Stack.Screen options={{ title: displayName }} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              card.refetch();
              rounds.refetch();
            }}
            tintColor={Colors.gold}
          />
        }
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerKicker}>{isOwn ? 'YOUR CARD' : 'ECLECTIC CARD'}</Text>
            <Text style={styles.headerName} numberOfLines={2}>
              {displayName}
            </Text>
            {row ? (
              <Text style={styles.headerMeta}>
                Position {row.place} · {row.rounds_played} {row.rounds_played === 1 ? 'round' : 'rounds'}
              </Text>
            ) : null}
          </View>
          <View style={styles.totalBox}>
            <Text style={styles.totalLabel}>NET</Text>
            <Text style={styles.totalValue}>{total ?? '–'}</Text>
            <Text style={styles.totalPar}>{formatToPar(toPar)}</Text>
          </View>
        </View>

        {card.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={Colors.gold} />
          </View>
        ) : card.isError ? (
          <Text style={styles.errorText}>{card.error?.message}</Text>
        ) : (
          <View style={styles.card}>
            <HoleRow rows={front} label="Out" />
            <View style={{ height: 10 }} />
            <HoleRow rows={back} label="In" />
            <View style={styles.cardFooter}>
              <Text style={styles.cardFooterText}>
                Out {sum(front) ?? '–'} · In {sum(back) ?? '–'} · Total {total ?? '–'}
              </Text>
              {holesScored < 18 ? <Text style={styles.cardFooterMuted}>Holes: {holesScored}/18</Text> : null}
            </View>
            <View style={styles.legend}>
              <LegendDot colour={Colors.success} label="Under par" />
              <LegendDot colour={Colors.white} label="Par" />
              <LegendDot colour={Colors.textMuted} label="Over par" />
            </View>
          </View>
        )}

        <Text style={styles.sectionLabel}>ROUNDS</Text>
        {rounds.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={Colors.gold} />
          </View>
        ) : rounds.isError ? (
          <Text style={styles.errorText}>{rounds.error?.message}</Text>
        ) : (rounds.data ?? []).length === 0 ? (
          <Text style={styles.emptyText}>No rounds entered yet.</Text>
        ) : (
          (rounds.data ?? []).map((r) => (
            <RoundItem key={r.round_id} round={r} isOwn={isOwn} memberId={id} holes={cardRows} />
          ))
        )}
      </ScrollView>
    </>
  );
}

function LegendDot({ colour, label }: { colour: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: colour }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function HoleRow({ rows, label }: { rows: CardRow[]; label: string }) {
  return (
    <View>
      <View style={styles.gridRow}>
        {rows.map((r) => (
          <View key={r.hole} style={styles.cell}>
            <Text style={styles.cellHole}>{r.hole}</Text>
            <Text style={styles.cellPar}>P{r.par}</Text>
            <Text style={[styles.cellNet, { color: netColour(r.best_net, r.par) }]}>{r.best_net ?? '–'}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.gridLabel}>
        {label} {sum(rows) ?? '–'}
      </Text>
    </View>
  );
}

function RoundItem({
  round,
  isOwn,
  memberId,
  holes,
}: {
  round: MemberRound;
  isOwn: boolean;
  memberId: string;
  holes: CardRow[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const showGross = isOwn && !!round.gross_scores;

  const onDelete = async () => {
    const ok = await confirmAsync(
      'Delete this round?',
      `${formatRoundDate(round.played_on)} will be removed from your card.`,
      'Delete',
      true
    );
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteRound(round.round_id);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: eclecticKeys.rounds(memberId) }),
        queryClient.invalidateQueries({ queryKey: eclecticKeys.card(memberId) }),
        queryClient.invalidateQueries({ queryKey: eclecticKeys.leaderboard }),
        queryClient.invalidateQueries({ queryKey: eclecticKeys.lastHandicap }),
      ]);
    } catch (e) {
      showMessage("Couldn't delete", e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <View style={styles.round}>
      <TouchableOpacity style={styles.roundHead} onPress={() => setOpen((o) => !o)} activeOpacity={0.75}>
        <View style={{ flex: 1 }}>
          <Text style={styles.roundDate}>{formatRoundDate(round.played_on)}</Text>
          <Text style={styles.roundMeta}>
            CH {round.course_handicap} · Shots: {round.allowance}
            {round.holes_played < 18 ? ` · ${round.holes_played} holes` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', marginRight: 8 }}>
          <Text style={styles.roundNetLabel}>NET</Text>
          <Text style={styles.roundNet}>{round.net_total ?? '–'}</Text>
        </View>
        {open ? <ChevronUp size={22} color={Colors.textMuted} /> : <ChevronDown size={22} color={Colors.textMuted} />}
      </TouchableOpacity>

      {isOwn ? (
        <View style={styles.ownActions}>
          {round.editable ? (
            <View style={styles.roundActions}>
              <TouchableOpacity
                style={styles.editBtn}
                onPress={() => router.push({ pathname: '/eclectic/enter', params: { roundId: round.round_id } })}
                testID={`round-edit-${round.round_id}`}
              >
                <Pencil size={18} color={Colors.darkGreen} />
                <Text style={styles.editText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={onDelete} disabled={deleting}>
                {deleting ? (
                  <ActivityIndicator color={Colors.error} />
                ) : (
                  <>
                    <Trash2 size={18} color={Colors.error} />
                    <Text style={styles.deleteText}>Delete</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.locked}>
              <Lock size={14} color={Colors.textMuted} />
              <Text style={styles.lockedText}>Locked</Text>
            </View>
          )}
        </View>
      ) : null}

      {open ? (
        <View style={styles.roundBody}>
          {[0, 9].map((start) => (
            <View key={start} style={{ marginBottom: 8 }}>
              <View style={styles.gridRow}>
                {Array.from({ length: 9 }, (_, i) => start + i).map((i) => {
                  const net = round.net_scores?.[i] ?? null;
                  const par = holes[i]?.par ?? 4;
                  return (
                    <View key={i} style={styles.smallCell}>
                      <Text style={styles.cellHole}>{i + 1}</Text>
                      <Text style={[styles.smallNet, { color: netColour(net, par) }]}>{net ?? '–'}</Text>
                      {showGross ? (
                        <Text style={styles.smallGross}>{round.gross_scores?.[i] ?? '–'}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
          {showGross ? <Text style={styles.grossNote}>Top: net · Bottom: your gross</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.backgroundDark },
  header: { flexDirection: 'row', alignItems: 'center', padding: 20, gap: 16 },
  headerKicker: { color: Colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  headerName: { color: Colors.white, fontSize: 28, fontWeight: '800', marginTop: 4 },
  headerMeta: { color: Colors.textSecondary, fontSize: 15, marginTop: 4 },
  totalBox: {
    alignItems: 'center',
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.goldDark,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 92,
  },
  totalLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  totalValue: { color: Colors.white, fontSize: 36, fontWeight: '800' },
  totalPar: { color: Colors.gold, fontSize: 16, fontWeight: '700' },
  loading: { padding: 24, alignItems: 'center' },
  errorText: { color: Colors.error, fontSize: 16, paddingHorizontal: 20, paddingVertical: 12 },
  emptyText: { color: Colors.textSecondary, fontSize: 16, paddingHorizontal: 20 },
  card: {
    marginHorizontal: 12,
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 18,
    padding: 10,
  },
  gridRow: { flexDirection: 'row', gap: 3 },
  cell: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: Colors.backgroundDark,
    borderRadius: 8,
    paddingVertical: 6,
  },
  cellHole: { color: Colors.gold, fontSize: 12, fontWeight: '800' },
  cellPar: { color: Colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },
  cellNet: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  gridLabel: { color: Colors.textSecondary, fontSize: 13, fontWeight: '700', textAlign: 'right', marginTop: 4 },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    paddingHorizontal: 4,
  },
  cardFooterText: { color: Colors.white, fontSize: 16, fontWeight: '700' },
  cardFooterMuted: { color: Colors.textMuted, fontSize: 14, fontWeight: '700' },
  legend: { flexDirection: 'row', gap: 14, marginTop: 10, paddingHorizontal: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: Colors.textSecondary, fontSize: 12 },
  sectionLabel: {
    color: Colors.gold,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
    paddingHorizontal: 20,
    marginTop: 26,
    marginBottom: 10,
  },
  round: {
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  roundHead: { flexDirection: 'row', alignItems: 'center', padding: 14, minHeight: 64 },
  roundDate: { color: Colors.white, fontSize: 18, fontWeight: '700' },
  roundMeta: { color: Colors.textSecondary, fontSize: 14, marginTop: 3 },
  roundNetLabel: { color: Colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  roundNet: { color: Colors.white, fontSize: 26, fontWeight: '800' },
  roundBody: { paddingHorizontal: 10, paddingBottom: 12 },
  smallCell: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: Colors.backgroundDark,
    borderRadius: 8,
    paddingVertical: 6,
  },
  smallNet: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  smallGross: { color: Colors.textMuted, fontSize: 12, fontWeight: '600', marginTop: 1 },
  grossNote: { color: Colors.textMuted, fontSize: 12, marginBottom: 6 },
  ownActions: { paddingHorizontal: 14, paddingBottom: 12 },
  roundActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  editBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: Colors.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  editText: { color: Colors.darkGreen, fontSize: 16, fontWeight: '800' },
  deleteBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.error,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteText: { color: Colors.error, fontSize: 16, fontWeight: '800' },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, alignSelf: 'flex-start' },
  lockedText: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
});
