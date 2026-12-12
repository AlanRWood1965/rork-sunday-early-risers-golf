import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { normaliseAllowance } from '@/utils/eclectic';

export interface CourseHole {
  hole: number;
  par: number;
  stroke_index: number;
}

export interface EclecticSettings {
  season_start: string;
  season_end: string;
  allowance_pct: number;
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

export const isMember = () => rpc<boolean>('is_member');
export const isAdmin = () => rpc<boolean>('is_admin');
export const fetchLeaderboard = async () => (await rpc<LeaderboardRow[] | null>('eclectic_leaderboard')) ?? [];
export const fetchCard = async (memberId: string) =>
  ((await rpc<CardRow[] | null>('eclectic_card', { p_member_id: memberId })) ?? []).sort((a, b) => a.hole - b.hole);
export const fetchMemberRounds = async (memberId: string) =>
  ((await rpc<MemberRound[] | null>('member_rounds', { p_member_id: memberId })) ?? []).sort((a, b) =>
    a.played_on < b.played_on ? 1 : a.played_on > b.played_on ? -1 : 0
  );
export const fetchLastCourseHandicap = () => rpc<number | null>('my_last_course_handicap');
export const fetchGrossExport = async () => (await rpc<GrossExportRow[] | null>('admin_gross_export')) ?? [];

// ---- Writes (RPC only) ----

export const submitRound = (playedOn: string, courseHandicap: number, gross: (number | null)[]) =>
  rpc<string>('submit_round', { p_played_on: playedOn, p_course_handicap: courseHandicap, p_gross: gross });

export const updateRound = (roundId: string, playedOn: string, courseHandicap: number, gross: (number | null)[]) =>
  rpc<unknown>('update_round', {
    p_round_id: roundId,
    p_played_on: playedOn,
    p_course_handicap: courseHandicap,
    p_gross: gross,
  });

export const deleteRound = (roundId: string) => rpc<unknown>('delete_round', { p_round_id: roundId });

export const voidRound = (roundId: string, reason: string) =>
  rpc<unknown>('void_round', { p_round_id: roundId, p_reason: reason });

// ---- Course + season, cached after the first load ----

const CONFIG_CACHE_KEY = 'eclectic_config_cache';

async function fetchConfig(): Promise<EclecticConfig> {
  try {
    const [holesRes, settingsRes] = await Promise.all([
      supabase.from('course_holes').select('hole, par, stroke_index').order('hole'),
      supabase.from('eclectic_settings').select('season_start, season_end, allowance_pct').limit(1).maybeSingle(),
    ]);
    if (holesRes.error) fail(holesRes.error);
    if (settingsRes.error) fail(settingsRes.error);
    if (!settingsRes.data) throw new EclecticError('The season settings are missing.');
    const config: EclecticConfig = {
      holes: (holesRes.data ?? []) as CourseHole[],
      settings: {
        season_start: String(settingsRes.data.season_start).slice(0, 10),
        season_end: String(settingsRes.data.season_end).slice(0, 10),
        allowance_pct: normaliseAllowance(settingsRes.data.allowance_pct as number),
      },
    };
    AsyncStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(config)).catch(() => {});
    return config;
  } catch (e) {
    const cached = await AsyncStorage.getItem(CONFIG_CACHE_KEY).catch(() => null);
    if (cached) return JSON.parse(cached) as EclecticConfig;
    throw e;
  }
}

export const eclecticKeys = {
  config: ['eclectic', 'config'] as const,
  leaderboard: ['eclectic', 'leaderboard'] as const,
  card: (id: string) => ['eclectic', 'card', id] as const,
  rounds: (id: string) => ['eclectic', 'rounds', id] as const,
  lastHandicap: ['eclectic', 'lastHandicap'] as const,
  all: ['eclectic'] as const,
};

export function useEclecticConfig(enabled = true) {
  return useQuery({
    queryKey: eclecticKeys.config,
    queryFn: fetchConfig,
    staleTime: Infinity,
    gcTime: Infinity,
    enabled,
  });
}

export function useLeaderboard(enabled = true) {
  return useQuery({ queryKey: eclecticKeys.leaderboard, queryFn: fetchLeaderboard, enabled });
}

export function useCard(memberId: string) {
  return useQuery({ queryKey: eclecticKeys.card(memberId), queryFn: () => fetchCard(memberId), enabled: !!memberId });
}

export function useMemberRounds(memberId: string | null | undefined) {
  return useQuery({
    queryKey: eclecticKeys.rounds(memberId ?? ''),
    queryFn: () => fetchMemberRounds(memberId ?? ''),
    enabled: !!memberId,
  });
}

export function useLastCourseHandicap(enabled = true) {
  return useQuery({ queryKey: eclecticKeys.lastHandicap, queryFn: fetchLastCourseHandicap, enabled });
}
