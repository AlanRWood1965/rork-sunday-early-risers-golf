import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export const DRAFT_KEY = 'eclectic_draft';

export interface EclecticDraft {
  userId: string;
  roundId: string | null; // null = new round
  playedOn: string;
  handicap: string;
  gross: number[];
  winterGreen: boolean[];
  savedAt: number;
}

export async function loadDraft(): Promise<EclecticDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as EclecticDraft;
    if (!Array.isArray(d.gross) || d.gross.length !== 18) return null;
    return d;
  } catch {
    return null;
  }
}

export async function saveDraft(d: EclecticDraft): Promise<void> {
  await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(d)).catch(() => {});
}

export async function clearDraft(): Promise<void> {
  await AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
}

/** One-off banner message shown on the leaderboard (e.g. after a round is saved). */
interface FlashState {
  message: string | null;
  roundId: string | null;
  show: (m: string, roundId?: string | null) => void;
  clear: () => void;
}

export const useEclecticFlash = create<FlashState>((set) => ({
  message: null,
  roundId: null,
  show: (message, roundId) => set({ message, roundId: roundId ?? null }),
  clear: () => set({ message: null, roundId: null }),
}));
