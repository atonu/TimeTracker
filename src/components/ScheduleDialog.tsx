"use client";

import { useEffect, useState } from "react";
import { dayGoal, leftText } from "@/lib/planner";
import type { Plan } from "@/lib/room";
import { uid, type Topic } from "@/lib/tracker";
import DurationField from "./DurationField";

type Props = {
  plan: Plan;
  spentMs: number;
  /** The topic this plan had before, if any. It comes back with its name, colour and daily time. */
  topic: Topic | undefined;
  onAdd: (t: Topic) => void;
  onClose: () => void;
};

const PRESETS = [30, 60, 120, 180];

/** "Add to my day": only asks how much of the plan to do per day. */
export default function ScheduleDialog({ plan, spentMs, topic, onAdd, onClose }: Props) {
  const [minutes, setMinutes] = useState(Math.round((topic?.goalMs ?? dayGoal(plan, spentMs)) / 60000));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const valid = minutes > 0 && minutes <= 24 * 60;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog plan-dialog"
        role="dialog"
        aria-modal
        aria-label={`Add ${plan.title} to my day`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          onAdd({
            id: uid(),
            title: topic?.title ?? plan.title,
            color: topic?.color ?? plan.color,
            kind: topic?.kind ?? "signal",
            goalMs: minutes * 60000,
            startedAt: null,
          });
          onClose();
        }}
      >
        <h2>Add {plan.title} to my day</h2>
        <DurationField label="Time for the day" value={minutes} onChange={setMinutes} maxHours={24} presets={PRESETS}>
          <small className="field-hint">{leftText(plan, spentMs)} in the planner.</small>
        </DurationField>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn-text cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={!valid} autoFocus>
            Add to my day
          </button>
        </div>
      </form>
    </div>
  );
}
