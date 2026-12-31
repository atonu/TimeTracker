"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_PLAN_HOURS, type Plan } from "@/lib/room";
import { COLORS, uid } from "@/lib/tracker";
import ConfirmInline from "./ConfirmInline";
import DurationField from "./DurationField";

type Props = {
  /** Entry to edit, or null for a new one. */
  plan: Plan | null;
  /** Colour offered for a new entry. */
  color: string;
  onSave: (p: Plan) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

const PRESETS = [5, 10, 20, 40].map((h) => h * 60);

/** Creates or edits something in the planner: a title and the total time set aside for it. */
export default function PlanDialog({ plan, color: suggested, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(plan?.title ?? "");
  const [color, setColor] = useState(plan?.color ?? suggested);
  const [total, setTotal] = useState(Math.round((plan?.totalMs ?? 10 * 3600e3) / 60000));
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const valid = title.trim().length > 0 && total > 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSave({ id: plan?.id ?? uid(), title: title.trim(), color, totalMs: total * 60000 });
    onClose();
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog plan-dialog" onSubmit={submit} role="dialog" aria-modal aria-label={plan ? "Edit plan" : "Add to planner"}>
        <h2>{plan ? "Edit plan" : "Add to planner"}</h2>

        <label className="field">
          <span>Title</span>
          <input ref={titleRef} value={title} maxLength={50} placeholder="e.g. Read a book" onChange={(e) => setTitle(e.target.value)} />
        </label>

        <DurationField label="Time in total" value={total} onChange={setTotal} maxHours={MAX_PLAN_HOURS} presets={PRESETS} />

        <div className="field">
          <span>Color</span>
          <div className="swatches">
            {COLORS.map((c) => (
              <button
                type="button"
                key={c}
                className={`swatch${c === color ? " on" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                aria-pressed={c === color}
              />
            ))}
          </div>
        </div>

        <div className="actions">
          {plan && (
            <ConfirmInline
              message="Delete plan?"
              onConfirm={() => {
                onDelete(plan.id);
                onClose();
              }}
              trigger={(ask) => (
                <button type="button" className="btn-text danger" onClick={ask}>
                  Delete
                </button>
              )}
            />
          )}
          <span className="spacer" />
          <button type="button" className="btn-text cancel-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={!valid}>
            {plan ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </div>
  );
}
