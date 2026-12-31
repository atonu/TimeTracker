"use client";

import { useEffect, useState } from "react";
import { fmtDuration, type Topic } from "@/lib/tracker";

type Props = {
  topic: Topic;
  /** Time booked today, including the running timer. */
  spentMs: number;
  /** Time since an unanswered check-in, or 0. */
  sinceCheckMs: number;
  /** Removes `ms` (may be 0), then carries on, stops, or changes nothing else. */
  onApply: (ms: number, then: "go" | "stop" | "none") => void;
  onClose: () => void;
};

const MIN = 60000;

/** Takes time off that was not really spent on the topic, and offers to keep going past a finished goal. */
export default function DriftDialog({ topic, spentMs, sinceCheckMs, onApply, onClose }: Props) {
  const [mins, setMins] = useState(0);
  // Frozen when the dialog opens, so the choice does not move while someone is reading it.
  const [since] = useState(() => Math.floor(Math.min(sinceCheckMs, spentMs) / MIN));
  const running = topic.startedAt != null;
  const done = !running && spentMs >= topic.goalMs;
  const canGoOn = done && topic.kind !== "noise";
  const max = Math.floor(spentMs / MIN);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const picks = [5, 10, 20, 40].filter((m) => m <= max && m !== since);
  const ms = Math.min(mins, max) * MIN;
  const pick = (m: number) => setMins((v) => (v === m ? 0 : m));

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog drift" role="dialog" aria-modal aria-label={`Today's time on ${topic.title}`}>
        <h2>{done ? `${topic.title} is done for today` : running ? "Happens to everyone" : topic.title}</h2>
        <p className="share-note">
          {fmtDuration(spentMs).replace("—", "Less than a minute")} counted today.{" "}
          {max > 0 ? "If some of it wasn't really this, take it off." : ""}
        </p>

        {max > 0 && (
          <div className="field">
            <span>Take off</span>
            <div className="chips">
              {since > 0 && (
                <button type="button" className={`chip${mins === since ? " on" : ""}`} aria-pressed={mins === since} onClick={() => pick(since)}>
                  Since the check-in ({fmtDuration(since * MIN)})
                </button>
              )}
              {picks.map((m) => (
                <button type="button" key={m} className={`chip${mins === m ? " on" : ""}`} aria-pressed={mins === m} onClick={() => pick(m)}>
                  {m}m
                </button>
              ))}
              <label className="chip drift-custom">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={max}
                  value={mins || ""}
                  placeholder="0"
                  aria-label="Minutes to take off"
                  onChange={(e) => setMins(Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                />
                min
              </label>
            </div>
          </div>
        )}

        <div className="actions">
          <button type="button" className="btn-text cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <span className="spacer" />
          {running && (
            <button type="button" className="btn-ghost" onClick={() => onApply(ms, "stop")}>
              Stop here
            </button>
          )}
          {running || (canGoOn && ms === 0) ? (
            <button type="button" className="btn-primary" onClick={() => onApply(ms, "go")}>
              Keep going
            </button>
          ) : (
            <button type="button" className="btn-primary" disabled={ms === 0} onClick={() => onApply(ms, "none")}>
              Take off
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
