import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { normaliseAllowance, toDateOnly } from '@/utils/eclectic';

export interface CourseHole {
  hole: number;
  par: number;
  stroke_index: number;
}

export interface EclecticSettings {
  season_start: string;
  season_end: string;
  allowance_pct: number;
  /** Sundays the course is closed, as YYYY-MM-DD strings. */
  closed_dates: string[];
}

export interface EclecticConfig {
  holes: CourseHole[];
  settings: EclecticSettings;
}

export interface LeaderboardRow {
  place: number;
  member_id: string;
  full_name: string;
  rounds_played: number;
  holes_completed: number;
  net_total: number | null;
  net_to_par: number | null;
  // Countback splits (optional so older cached/partial rows still type-check).
  back_nine?: number | null;
  last_six?: number | null;
  last_three?: number | null;
  last_hole?: number | null;
  decided_on_countback?: boolean | null;
}

export interface GrossLeaderboardRow {
  place: number;
  member_id: string;
  full_name: string;
  rounds_played: number;
  holes_completed: number;
  gross_total: number | null;
  gross_to_par: number | null;
  back_nine?: number | null;
  last_six?: number | null;
  last_three?: number | null;
  last_hole?: number | null;
  decided_on_countback?: boolean | null;
}

export interface GrossCardRow {
  hole: number;
  par: number;
  stroke_index: number;
  best_gross: number | null;
  achieved_on: string | null;
}

export interface CardRow {
  hole: number;
  par: number;
  stroke_index: number;
  best_net: number | null;
  achieved_on: string | null;
}

export interface MemberRound {
  round_id: string;
  played_on: string;
  course_handicap: number;
  allowance: number;
  holes_played: number;
  net_scores: (number | null)[];
  net_total: number | null;
  gross_total?: number | null;
  gross_scores: (number | null)[] | null;
  editable: boolean;
}

export interface GrossExportRow {
  full_name: string;
  net_total: number | null;
  gross_eclectic: number | null;
  rounds_played: number;
}

/** Error carrying the database's own message, shown to the user as is. */
export class EclecticError extends Error {}

function fail(error: { message?: string } | null | undefined): never {
  throw new EclecticError(error?.message || 'Something went wrong. Please try again.');
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error);
  return data as T;
}

// ---- Reads ----
// eclectic_leaderboard() already sorts rows in the database (including countback
// splits on level net totals). Never re-sort leaderboard rows in the app —
// display them exactly in the order received.

export const isMember = () => rpc<boolean>('is_member');
export const isAdmin = () => rpc<boolean>('is_admin');
export const fetchLeaderboard = async () => (await rpc<LeaderboardRow[] | null>('eclectic_leaderboard')) ?? [];
// Gross board mirrors the net board server-side; display order is never re-sorted here.
export const fetchGrossLeaderboard = async () =>
  (await rpc<GrossLeaderboardRow[] | null>('eclectic_gross_leaderboard')) ?? [];
export const fetchCard = async (memberId: string) =>
  ((await rpc<CardRow[] | null>('eclectic_card', { p_member_id: memberId })) ?? []).sort((a, b) => a.hole - b.hole);
export const fetchGrossCard = async (memberId: string) =>
  ((await rpc<GrossCardRow[] | null>('eclectic_gross_card', { p_member_id: memberId })) ?? []).sort((a, b) => a.hole - b.hole);
export const fetchMemberRounds = async (memberId: string) =>
  ((await rpc<MemberRound[] | null>('member_rounds', { p_member_id: memberId })) ?? []).sort((a, b) =>
    a.played_on < b.played_on ? 1 : a.played_on > b.played_on ? -1 : 0
  );
export const fetchLastCourseHandicap = () => rpc<number | null>('my_last_course_handicap');

/**
 * Current handicap allowance percentage for DISPLAY only.
 * Comes from eclectic_allowance_pct; never used to calculate shots.
 * Returns null-handling to callers via a thrown EclecticError so the UI
 * can fall back to text without a figure.
 */
export async function fetchAllowancePct(): Promise<number> {
  const data = await rpc<unknown>('eclectic_allowance_pct');
  let v: unknown = data;
  if (Array.isArray(v)) v = v[0];
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    v = o.allowance_pct ?? o.pct ?? o.value ?? o.allowance ?? null;
    if (Array.isArray(v)) v = v[0];
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) {
    throw new EclecticError('eclectic_allowance_pct returned no usable percentage.');
  }
  // The RPC returns an integer percentage; tolerate a fraction-style value.
  return Math.round(n < 1 ? n * 100 : n);
}
export const fetchGrossExport = async () => (await rpc<GrossExportRow[] | null>('admin_gross_export')) ?? [];

// ---- Writes (RPC only) ----

export const submitRound = (playedOn: string, courseHandicap: number, gross: (number | null)[]) =>
  rpc<string>('submit_round', { p_played_on: playedOn, p_course_handicap: courseHandicap, p_gross: gross });

export const voidRound = (roundId: string, reason: string) =>
  rpc<unknown>('void_round', { p_round_id: roundId, p_reason: reason });

// ---- Course + season ----
// Read from the database on every load. Nothing is persisted on the device, so
// season_start / season_end always reflect eclectic_settings as it currently stands.
// Settings are fetched on their own (fetchEclecticSettings), separately from
// course_holes, so a failure reading the course can never hide the season dates
// (or the "Enter a round" button) on the leaderboard.

export async function fetchEclecticSettings(): Promise<EclecticSettings> {
  // closed_dates is read alongside the other settings. If the column has not
  // been added to the table yet, fall back to the original select so the rest
  // of the settings keep loading exactly as before.
  let res = await supabase
    .from('eclectic_settings')
    .select('season_start, season_end, allowance_pct, closed_dates')
    .limit(1);
  if (res.error && /closed_dates/.test(res.error.message ?? '')) {
    res = (await supabase.from('eclectic_settings').select('season_start, season_end, allowance_pct').limit(1)) as unknown as typeof res;
  }
  const { data, error } = res;
  if (error) fail(error);
  const row = (data ?? [])[0] as
    | { season_start: string; season_end: string; allowance_pct: number; closed_dates?: unknown }
    | undefined;
  if (!row) {
    throw new EclecticError('eclectic_settings returned no rows. Add the season row in Supabase.');
  }
  const seasonStart = toDateOnly(row.season_start);
  const seasonEnd = toDateOnly(row.season_end);
  if (!seasonStart || !seasonEnd) {
    throw new EclecticError(
      `eclectic_settings dates are not YYYY-MM-DD (season_start=${String(row.season_start)}, season_end=${String(row.season_end)}).`
    );
  }
  const closedDates = Array.isArray(row.closed_dates)
    ? [...new Set(row.closed_dates.map((d) => toDateOnly(String(d))).filter((d): d is string => d !== null))]
    : [];
  return {
    season_start: seasonStart,
    season_end: seasonEnd,
    allowance_pct: normaliseAllowance(row.allowance_pct),
    closed_dates: closedDates,
  };
}

async function fetchConfig(): Promise<EclecticConfig> {
  const [holesRes, settingsRes] = await Promise.allSettled([
    supabase.from('course_holes').select('hole, par, stroke_index').order('hole'),
    fetchEclecticSettings(),
  ]);
  if (settingsRes.status === 'rejected') throw settingsRes.reason;
  if (holesRes.status === 'rejected') fail(holesRes.reason as { message?: string });
  if (holesRes.value.error) fail(holesRes.value.error);
  return {
    holes: (holesRes.value.data ?? []) as CourseHole[],
    settings: settingsRes.value,
  };
}

export const eclecticKeys = {
  config: ['eclectic', 'config'] as const,
  settings: ['eclectic', 'settings'] as const,
  leaderboard: ['eclectic', 'leaderboard'] as const,
  grossLeaderboard: ['eclectic', 'grossLeaderboard'] as const,
  card: (id: string) => ['eclectic', 'card', id] as const,
  grossCard: (id: string) => ['eclectic', 'grossCard', id] as const,
  rounds: (id: string) => ['eclectic', 'rounds', id] as const,
  lastHandicap: ['eclectic', 'lastHandicap'] as const,
  allowancePct: ['eclectic', 'allowancePct'] as const,
  all: ['eclectic'] as const,
};

/** Season settings on their own — always refetched on mount, never cached across restarts. */
export function useEclecticSettings(enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.settings,
    queryFn: fetchEclecticSettings,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: true,
    enabled,
  });
}

export function useEclecticConfig(enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.config,
    queryFn: fetchConfig,
    // Always stale: every mount re-reads eclectic_settings, and nothing survives an app restart.
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: true,
    enabled,
  });
}

export function useLeaderboard(enabled = true) {
  return useQuery({ queryKey: eclecticKeys.leaderboard, queryFn: fetchLeaderboard, enabled });
}

export function useGrossLeaderboard(enabled = true) {
  return useQuery({ queryKey: eclecticKeys.grossLeaderboard, queryFn: fetchGrossLeaderboard, enabled });
}

export function useCard(memberId: string, enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.card(memberId),
    queryFn: () => fetchCard(memberId),
    enabled: !!memberId && enabled,
  });
}

export function useGrossCard(memberId: string, enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.grossCard(memberId),
    queryFn: () => fetchGrossCard(memberId),
    enabled: !!memberId && enabled,
  });
}

export function useMemberRounds(memberId: string | null | undefined) {
  return useQuery({
    queryKey: eclecticKeys.rounds(memberId ?? ''),
    queryFn: () => fetchMemberRounds(memberId ?? ''),
    enabled: !!memberId,
  });
}

export function useAllowancePct(enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.allowancePct,
    queryFn: fetchAllowancePct,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: true,
    enabled,
  });
}

export function useLastCourseHandicap(enabled = true) {
  return useQuery({ queryKey: eclecticKeys.lastHandicap, queryFn: fetchLastCourseHandicap, enabled });
}
