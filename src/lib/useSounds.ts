"use client";

import { useEffect, useRef } from "react";
import { playBurst, playChime, stopSound, unlockAudio } from "./alarm";
import { dayKey, isRinging, type Log, type Topic } from "./tracker";

type Args = { topics: Topic[]; log: Log; now: number; hydrated: boolean; stopAlarms: () => void };

/** The room's sounds, the same on every page: the alarm when a break ends and a chime when a goal is reached. */
export function useSounds({ topics, log, now, hydrated, stopAlarms }: Args) {
  // Browsers only allow sound after a gesture: unlock audio on the first interaction.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Alarm sound: a 10 s chime when the break ends, then again every 5 minutes until stopped.
  const played = useRef(new Map<string, number>());
  useEffect(() => {
    const ringing = topics.filter((t) => isRinging(t, now));
    const ids = new Set(ringing.map((t) => t.id));
    for (const id of [...played.current.keys()]) if (!ids.has(id)) played.current.delete(id);
    if (ringing.length === 0) {
      stopSound();
      return;
    }
    for (const t of ringing) {
      const elapsed = now - (t.breakUntil as number);
      const cycle = Math.floor(elapsed / 300000);
      const phase = elapsed % 300000;
      if (phase < 10000 && played.current.get(t.id) !== cycle && playBurst(10 - phase / 1000)) {
        played.current.set(t.id, cycle);
      }
    }
  }, [now, topics]);

  // Goal reached: play a soft chime once, the moment a topic's time for today runs out.
  // The first load only records what is already done, so opening a page stays silent.
  const doneBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const key = dayKey(now);
    const doneNow = new Set(
      topics.filter((t) => !t.archivedAt && (log[key]?.[t.id] ?? 0) >= t.goalMs && t.goalMs > 0).map((t) => t.id),
    );
    if (doneBefore.current) {
      for (const id of doneNow) if (!doneBefore.current.has(id)) playChime();
    }
    doneBefore.current = doneNow;
  }, [log, topics, now, hydrated]);

  return {
    ringingCount: topics.filter((t) => isRinging(t, now)).length,
    stopAll: () => {
      stopSound();
      stopAlarms();
    },
  };
}
