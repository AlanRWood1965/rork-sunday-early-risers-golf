export const HOLES = 18;
export const MIN_GROSS = 1;
export const MAX_GROSS = 15;
export const MIN_HANDICAP = -5;
export const MAX_HANDICAP = 60;

/** allowance_pct may be stored as 0.5 or as 50; normalise to a fraction. */
export function normaliseAllowance(pct: number | null | undefined): number {
  const n = Number(pct ?? 0.5);
  if (!Number.isFinite(n)) return 0.5;
  return n > 1 ? n / 100 : n;
}

/** Display-only help text for the allowance percentage. Never used to calculate shots. */
export function allowanceHelpText(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return 'You get a percentage of your course handicap.';
  }
  return `You get ${pct}% of your course handicap.`;
}

/**
 * Shots for the round: course handicap x allowance, rounded to the nearest
 * shot (halves away from zero). E.g. 7 x 75% = 5.25 -> 5; 9 x 75% = 6.75 -> 7.
 * Display/preview only - the submitted gross scores are scored server-side.
 */
export function roundShots(courseHandicap: number, allowancePct: number): number {
  const v = courseHandicap * allowancePct;
  return Math.sign(v) * Math.floor(Math.abs(v) + 0.5);
}

/** Shots received on one hole, matching the database. Negative means shots given back. */
export function shotsOnHole(n: number, strokeIndex: number): number {
  if (n >= 0) {
    return Math.floor(n / 18) + (strokeIndex <= n % 18 ? 1 : 0);
  }
  const m = -n;
  return -(Math.floor(m / 18) + (strokeIndex > 18 - (m % 18) ? 1 : 0));
}

export function formatToPar(value: number | null | undefined): string {
  if (value === null || value === undefined) return '–';
  if (value === 0) return 'E';
  return value > 0 ? `+${value}` : `${value}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

// ---- Dates (all as local calendar dates, YYYY-MM-DD) ----

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0);
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** Normalise anything date-like ("2027-04-01", "2027-04-01T00:00:00+00:00") to plain YYYY-MM-DD. */
export function toDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/**
 * Today in Europe/London as a plain YYYY-MM-DD string.
 * Computed from the UTC instant plus London's offset (GMT in winter,
 * BST = UTC+1 from the last Sunday of March to the last Sunday of October),
 * so it never depends on the device timezone or on Date parsing of the result.
 */
export function londonTodayISO(now: Date = new Date()): string {
  const utc = now.getTime();
  const year = now.getUTCFullYear();
  const lastSunday = (monthIndex: number) => {
    const d = new Date(Date.UTC(year, monthIndex + 1, 0));
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    return d.getTime();
  };
  const bstStart = lastSunday(2) + 60 * 60 * 1000; // 01:00 UTC, last Sunday in March
  const bstEnd = lastSunday(9) + 60 * 60 * 1000; // 01:00 UTC, last Sunday in October
  const offsetMs = utc >= bstStart && utc < bstEnd ? 60 * 60 * 1000 : 0;
  const london = new Date(utc + offsetMs);
  return `${london.getUTCFullYear()}-${pad(london.getUTCMonth() + 1)}-${pad(london.getUTCDate())}`;
}

/** Whole days from one YYYY-MM-DD date to another (end minus start), using UTC midnights so DST can't shift the count. */
export function daysBetweenISO(startISO: string, endISO: string): number {
  const toUtcMs = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((toUtcMs(endISO) - toUtcMs(startISO)) / 86400000);
}

/** Number of Sundays from `fromISO` to `toISO`, inclusive of both ends. */
export function countSundaysInclusive(fromISO: string, toISO: string): number {
  if (fromISO > toISO) return 0;
  const from = parseISODate(fromISO);
  const toSunday = (7 - from.getDay()) % 7; // days until the next Sunday (0 if already Sunday)
  const firstSunday = toISODate(new Date(from.getTime() + toSunday * 86400000));
  if (firstSunday > toISO) return 0;
  return 1 + Math.floor(daysBetweenISO(firstSunday, toISO) / 7);
}

/**
 * Countdown line counting playable Sundays, e.g. "41 Sundays left until the season ends".
 * Counts Sundays from max(today, season_start) through season_end inclusive, so a
 * Sunday still to be played today counts, and Sundays before the season starts don't.
 */
export function seasonCountdownText(todayISO: string, seasonStartISO: string, seasonEndISO: string): string {
  if (todayISO > seasonEndISO) return 'The season has ended';
  const from = todayISO > seasonStartISO ? todayISO : seasonStartISO;
  const sundays = countSundaysInclusive(from, seasonEndISO);
  if (sundays === 0) return 'No Sundays left this season';
  if (sundays === 1) return '1 Sunday left until the season ends';
  return `${sundays} Sundays left until the season ends`;
}

/** Inclusive string comparison of YYYY-MM-DD dates: start <= today <= end. */
export function isBetweenISO(today: string, start: string, end: string): boolean {
  return today >= start && today <= end;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "1 April 2027" */
export function formatLongDate(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Sun 2 May 2027" */
export function formatRoundDate(iso: string): string {
  const d = parseISODate(iso);
  return `${DAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** "1 Apr – 30 Sep 2027" */
export function formatSeasonRange(start: string, end: string): string {
  const s = parseISODate(start);
  const e = parseISODate(end);
  const sameYear = s.getFullYear() === e.getFullYear();
  const left = `${s.getDate()} ${MONTHS_SHORT[s.getMonth()]}${sameYear ? '' : ` ${s.getFullYear()}`}`;
  return `${left} – ${e.getDate()} ${MONTHS_SHORT[e.getMonth()]} ${e.getFullYear()}`;
}

/** Most recent Sunday on or before the given date. */
export function lastSundayOnOrBefore(iso: string): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() - d.getDay());
  return toISODate(d);
}

/** Every Sunday in the season, none later than today, newest first. */
export function selectableSundays(
  seasonStart: string,
  seasonEnd: string,
  today: string,
  closedDates?: Iterable<string>
): string[] {
  const closed = closedDates ? new Set(closedDates) : null;
  const upper = today < seasonEnd ? today : seasonEnd;
  const out: string[] = [];
  const d = parseISODate(lastSundayOnOrBefore(upper));
  while (toISODate(d) >= seasonStart) {
    const iso = toISODate(d);
    if (!closed || !closed.has(iso)) out.push(iso);
    d.setDate(d.getDate() - 7);
  }
  return out;
}

export function isOfflineError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /network request failed|failed to fetch|network error|load failed|internet connection|timed out|fetch failed/i.test(
    message
  );
}
