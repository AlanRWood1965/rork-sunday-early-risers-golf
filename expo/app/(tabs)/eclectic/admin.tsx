import { useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ban, Check, Download, User } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Colors from '@/constants/colors';
import { useEclecticAuth } from '@/hooks/useEclecticAuth';
import {
  eclecticKeys,
  fetchGrossExport,
  GrossExportRow,
  useLeaderboard,
  useMemberRounds,
  voidRound,
} from '@/services/eclectic';
import { confirmAsync, showMessage } from '@/utils/dialogs';
import { formatRoundDate } from '@/utils/eclectic';

function csvCell(v: string | number | null): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: GrossExportRow[]): string {
  const lines = [['Name', 'Net total', 'Gross eclectic', 'Rounds'].join(',')];
  for (const r of rows) {
    lines.push([r.full_name, r.net_total, r.gross_eclectic, r.rounds_played].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

export default function AdminScreen() {
  const { isAdmin } = useEclecticAuth();
  if (!isAdmin) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Admins only.</Text>
      </View>
    );
  }
  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <ExportSection />
      <VoidSection />
    </ScrollView>
  );
}

function ExportSection() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportCsv = async () => {
    setBusy(true);
    setError(null);
    try {
      const rows = await fetchGrossExport();
      const csv = toCsv(rows);
      const filename = `eclectic-gross-${new Date().toISOString().slice(0, 10)}.csv`;
      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const file = new File(Paths.cache, filename);
        file.create({ overwrite: true });
        file.write(csv);
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          UTI: 'public.comma-separated-values-text',
          dialogTitle: 'Eclectic gross export',
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Gross export</Text>
      <Text style={styles.sectionText}>Download every player's net total, gross eclectic and rounds as a CSV file.</Text>
      <TouchableOpacity style={[styles.primaryBtn, busy && styles.disabled]} onPress={exportCsv} disabled={busy} testID="admin-export">
        {busy ? (
          <ActivityIndicator color={Colors.darkGreen} />
        ) : (
          <>
            <Download size={20} color={Colors.darkGreen} />
            <Text style={styles.primaryText}>Share CSV</Text>
          </>
        )}
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function VoidSection() {
  const queryClient = useQueryClient();
  const board = useLeaderboard();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rounds = useMemberRounds(memberId);

  const player = board.data?.find((r) => r.member_id === memberId);
  const round = rounds.data?.find((r) => r.round_id === roundId);
  const canVoid = !!roundId && reason.trim().length > 0 && !busy;

  const doVoid = async () => {
    if (!canVoid || !round || !memberId) return;
    const ok = await confirmAsync(
      'Void this round?',
      `${player?.full_name ?? 'Player'} · ${formatRoundDate(round.played_on)}\nReason: ${reason.trim()}`,
      'Void round',
      true
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await voidRound(round.round_id, reason.trim());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: eclecticKeys.rounds(memberId) }),
        queryClient.invalidateQueries({ queryKey: eclecticKeys.card(memberId) }),
        queryClient.invalidateQueries({ queryKey: eclecticKeys.leaderboard }),
      ]);
      showMessage(
        'Round voided',
        `Round voided. ${player?.full_name ?? 'Player'} can now enter their round for ${formatRoundDate(round.played_on)} again.`
      );
      setRoundId(null);
      setReason('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Void a round</Text>

      <Text style={styles.step}>1. Pick a player</Text>
      {board.isLoading ? (
        <ActivityIndicator color={Colors.gold} />
      ) : board.isError ? (
        <Text style={styles.error}>{board.error?.message}</Text>
      ) : (board.data ?? []).length === 0 ? (
        <Text style={styles.muted}>No players have entered rounds yet.</Text>
      ) : (
        (board.data ?? []).map((p) => (
          <TouchableOpacity
            key={p.member_id}
            style={[styles.option, p.member_id === memberId && styles.optionActive]}
            onPress={() => {
              setMemberId(p.member_id);
              setRoundId(null);
              setError(null);
            }}
          >
            <User size={18} color={p.member_id === memberId ? Colors.gold : Colors.textMuted} />
            <Text style={styles.optionText}>{p.full_name}</Text>
            <Text style={styles.optionMeta}>{p.rounds_played} rds</Text>
            {p.member_id === memberId ? <Check size={18} color={Colors.gold} /> : null}
          </TouchableOpacity>
        ))
      )}

      {memberId ? (
        <>
          <Text style={styles.step}>2. Pick a round</Text>
          {rounds.isLoading ? (
            <ActivityIndicator color={Colors.gold} />
          ) : rounds.isError ? (
            <Text style={styles.error}>{rounds.error?.message}</Text>
          ) : (rounds.data ?? []).length === 0 ? (
            <Text style={styles.muted}>No rounds for this player.</Text>
          ) : (
            (rounds.data ?? []).map((r) => (
              <TouchableOpacity
                key={r.round_id}
                style={[styles.option, r.round_id === roundId && styles.optionActive]}
                onPress={() => setRoundId(r.round_id)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionText}>{formatRoundDate(r.played_on)}</Text>
                  <Text style={styles.optionSub}>
                    CH {r.course_handicap} · Shots {r.allowance} · Net {r.net_total ?? '–'}
                    {r.gross_scores ? ` · Gross ${r.gross_scores.reduce<number>((a, g) => a + (g ?? 0), 0)}` : ''}
                    {r.holes_played < 18 ? ` · ${r.holes_played} holes` : ''}
                  </Text>
                </View>
                {r.round_id === roundId ? <Check size={18} color={Colors.gold} /> : null}
              </TouchableOpacity>
            ))
          )}
        </>
      ) : null}

      {roundId ? (
        <>
          <Text style={styles.step}>3. Reason (required)</Text>
          <TextInput
            style={styles.input}
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Entered for the wrong Sunday"
            placeholderTextColor={Colors.textMuted}
            multiline
            testID="admin-void-reason"
          />
          <TouchableOpacity style={[styles.dangerBtn, !canVoid && styles.disabled]} onPress={doVoid} disabled={!canVoid}>
            {busy ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <>
                <Ban size={20} color={Colors.white} />
                <Text style={styles.dangerText}>Void round</Text>
              </>
            )}
          </TouchableOpacity>
        </>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.backgroundDark },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.backgroundDark },
  section: {
    backgroundColor: Colors.cardGreen,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: { color: Colors.white, fontSize: 22, fontWeight: '800' },
  sectionText: { color: Colors.textSecondary, fontSize: 15, marginTop: 6, lineHeight: 21 },
  step: { color: Colors.gold, fontSize: 13, fontWeight: '800', letterSpacing: 0.8, marginTop: 18, marginBottom: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Colors.backgroundDark,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    marginBottom: 6,
  },
  optionActive: { borderColor: Colors.gold, backgroundColor: 'rgba(201,165,78,0.1)' },
  optionText: { flex: 1, color: Colors.white, fontSize: 17, fontWeight: '700' },
  optionMeta: { color: Colors.textMuted, fontSize: 14 },
  optionSub: { color: Colors.textSecondary, fontSize: 13, marginTop: 2 },
  input: {
    minHeight: 80,
    borderRadius: 12,
    backgroundColor: Colors.backgroundDark,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    color: Colors.white,
    fontSize: 17,
    padding: 12,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    marginTop: 14,
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: Colors.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { color: Colors.darkGreen, fontSize: 18, fontWeight: '800' },
  dangerBtn: {
    marginTop: 14,
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: '#b23b3b',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dangerText: { color: Colors.white, fontSize: 18, fontWeight: '800' },
  disabled: { opacity: 0.4 },
  error: { color: '#ffb4b4', fontSize: 15, marginTop: 10, fontWeight: '600' },
  muted: { color: Colors.textSecondary, fontSize: 15 },
});
