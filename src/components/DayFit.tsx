"use client";

import { useEffect } from "react";
import { atMinutes, dayKey, fmtClock, fmtDuration, type Topic } from "@/lib/tracker";

type FitProps = {
  topics: Topic[];
  /** Milliseconds spent today per topic, running timers included. */
  spent: Record<string, number>;
  now: number;
  /** When the day should end, in minutes after midnight. */
  dayEnd: number;
};

/** Does what is still planned fit before the day ends? Assumes one topic at a time. */
export function dayFit({ topics, spent, now, dayEnd }: FitProps) {
  const planned = topics.reduce((sum, t) => sum + Math.max(0, t.goalMs - (spent[t.id] ?? 0)), 0);
  const free = Math.max(0, atMinutes(now, dayEnd) - now);
  const finish = now + planned;
  return { planned, free, finish, over: Math.max(0, planned - free), tomorrow: dayKey(finish) !== dayKey(now) };
}

const dur = (ms: number) => (ms > 0 && ms < 60000 ? "1m" : fmtDuration(ms).replace("—", "0m"));

/** The small line above the cards. Opens the day's settings. */
export function DayFitPill({ onOpen, ...p }: FitProps & { onOpen: () => void }) {
  const f = dayFit(p);
  const finish = `${f.tomorrow ? "tomorrow " : ""}${fmtClock(f.finish)}`;
  return (
    <button className={`fit-pill${f.over > 0 ? " over" : ""}`} onClick={onOpen} title="Your day">
      {f.planned === 0 ? (
        <span>All planned time is done</span>
      ) : (
        <>
          <span>
            <b>{dur(f.planned)}</b> planned
          </span>
          <span>
            <b>{dur(f.free)}</b> left<i> today</i>
          </span>
          <span className={f.tomorrow ? "late" : undefined}>
            <i>done </i>by <b>{finish}</b>
          </span>
        </>
      )}
    </button>
  );
}

const CHECKS = [0, 15, 25, 50];
const pad = (n: number) => String(n).padStart(2, "0");

type DialogProps = FitProps & {
  checkIn: number;
  onChange: (s: { dayEnd?: number; checkIn?: number }) => void;
  onClose: () => void;
};

/** When the day ends, and how often a running timer checks in. */
export default function DayDialog({ checkIn, onChange, onClose, ...p }: DialogProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const f = dayFit(p);
  const value = p.dayEnd >= 1440 ? "00:00" : `${pad(Math.floor(p.dayEnd / 60))}:${pad(p.dayEnd % 60)}`;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog day-dialog" role="dialog" aria-modal aria-label="Your day">
        <h2>Your day</h2>
        <p className="share-note" role="status">
          {f.planned === 0
            ? "Everything you planned for today is done."
            : f.over > 0
              ? `${dur(f.planned)} planned and ${dur(f.free)} left today. ${dur(f.over)} won't fit, so something can wait.`
              : `${dur(f.planned)} planned and ${dur(f.free)} left today. It fits, with ${dur(f.free - f.planned)} to spare.`}
        </p>

        <label className="field">
          <span>My day ends at</span>
          <input
            type="time"
            value={value}
            onChange={(e) => {
              const [h, m] = e.target.value.split(":").map(Number);
              if (!Number.isFinite(h) || !Number.isFinite(m)) return; // cleared while typing
              onChange({ dayEnd: h * 60 + m || 1440 });
            }}
          />
          <small className="field-hint">Topics start fresh at midnight, so that is the latest.</small>
        </label>

        <div className="field">
          <span>Ask &quot;Still on it?&quot; every</span>
          <div className="chips">
            {CHECKS.map((m) => (
              <button
                type="button"
                key={m}
                className={`chip${m === checkIn ? " on" : ""}`}
                aria-pressed={m === checkIn}
                onClick={() => onChange({ checkIn: m })}
              >
                {m === 0 ? "Off" : `${m}m`}
              </button>
            ))}
          </div>
        </div>

        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
