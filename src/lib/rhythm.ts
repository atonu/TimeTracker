// Gentle feedback from the history: how often a topic gets time and how long it usually takes.
// Never a streak that can break, and a day that has not started yet never counts against anyone.

import { shiftKey, type Log } from "./tracker";

const WORKED_MS = 60000; // less than a minute is a mis-tap, not a day of work
const LOOK_BACK = 30; // days used for "usually"
const MIN_DAYS = 3; // too few days say nothing about what is usual

export type Rhythm = {
  /** Days with time on this topic, out of `of`. */
  days: number;
  /** 7, or fewer when the topic is newer than that. 0 = nothing recorded yet. */
  of: number;
  /** Median time on the days it was worked on, today excluded. Null until there are enough days. */
  usualMs: number | null;
};

export function rhythm(log: Log, id: string, today: string): Rhythm {
  const worked = (key: string) => (log[key]?.[id] ?? 0) >= WORKED_MS;
  let first = "";
  for (const key of Object.keys(log)) if (worked(key) && (!first || key < first)) first = key;
  if (!first) return { days: 0, of: 0, usualMs: null };

  const end = worked(today) ? today : shiftKey(today, -1);
  let days = 0;
  let of = 0;
  for (let i = 0; i < 7; i++) {
    const key = shiftKey(end, -i);
    if (key < first) break;
    of++;
    if (worked(key)) days++;
  }

  const past: number[] = [];
  for (let i = 1; i <= LOOK_BACK; i++) {
    const key = shiftKey(today, -i);
    if (worked(key)) past.push(log[key][id]);
  }
  past.sort((a, b) => a - b);
  const m = past.length >> 1;
  const usualMs = past.length < MIN_DAYS ? null : past.length % 2 ? past[m] : (past[m - 1] + past[m]) / 2;
  return { days, of, usualMs };
}

/** "4 of the last 7 days". A pause is never spelled out as a zero. */
export function rhythmText(r: Rhythm): string {
  if (r.of === 0) return "";
  if (r.days === 0) return "Ready when you are";
  if (r.of < 7) return `${r.days} ${r.days === 1 ? "day" : "days"} so far`;
  return `${r.days} of the last 7 days`;
}

/** A plan based on what is usual, in 5 minute steps. Null when the current plan is already close. */
export function suggestedGoal(goalMs: number, usualMs: number | null): number | null {
  if (usualMs == null || Math.abs(usualMs - goalMs) <= Math.max(5 * 60000, goalMs * 0.15)) return null;
  const step = 5 * 60000;
  const next = Math.min(24 * 3600e3, Math.max(step, Math.round(usualMs / step) * step));
  return next === goalMs ? null : next;
}
