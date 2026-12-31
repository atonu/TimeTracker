// Wording and defaults for the planner. What a plan is, and how it changes, lives in room.ts.

import type { Plan } from "./room";
import { fmtDuration } from "./tracker";

/** "29h left", "Time used up" or "1h over". */
export function leftText(plan: Plan, spentMs: number): string {
  const left = Math.round(plan.totalMs / 60000) - Math.floor(spentMs / 60000);
  if (left > 0) return `${fmtDuration(left * 60000)} left`;
  return left === 0 ? "Time used up" : `${fmtDuration(-left * 60000)} over`;
}

/** Black or white text, whichever reads better on a card of this colour. */
export function inkOn(color: string): string {
  const hex = color.length < 6 ? color.slice(1, 4).replace(/./g, "$&$&") : color.slice(1, 7);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#0b0b0c" : "#ffffff";
}

/** A sensible first daily time: an hour, or what is left when that is less. */
export function dayGoal(plan: Plan, spentMs: number): number {
  const left = Math.ceil((plan.totalMs - spentMs) / 60000) * 60000;
  return left > 0 ? Math.min(3600e3, left) : 30 * 60000;
}
