"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { dayGoal, leftText } from "@/lib/planner";
import { planTopic, type Plan } from "@/lib/room";
import { COLORS, fmtDuration, uid, type Topic } from "@/lib/tracker";
import { rhythmText, suggestedGoal, type Rhythm } from "@/lib/rhythm";
import ConfirmInline from "./ConfirmInline";
import DurationField from "./DurationField";
import { CheckIcon, PlannerIcon } from "./icons";

type Props = {
  /** Existing topic to edit, or null to create a new one. */
  topic: Topic | null;
  /** What the history says about this topic. */
  rhythm: Rhythm | null;
  onSave: (t: Topic) => void;
  /** The room's planner, to create a topic from. Null where there is none. */
  planner: {
    href: string;
    plans: Plan[];
    spent: Record<string, number>;
    topics: Topic[];
    onSchedule: (planId: string, t: Topic) => void;
  } | null;
  onDelete: (id: string) => void;
  onClose: () => void;
};

const NOISE_COLOR = "#c9c9ce"; // noise topics are always light gray
const PRESETS = [30, 60, 120, 180, 240];

export default function TopicDialog({ topic, rhythm, planner, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(topic?.title ?? "");
  const [color, setColor] = useState(topic?.color ?? COLORS[0]);
  const [totalMin, setTotalMin] = useState(Math.round((topic?.goalMs ?? 30 * 60e3) / 60000));
  const [kind, setKind] = useState<"signal" | "noise">(topic?.kind ?? "signal");
  const [plan, setPlan] = useState<Plan | null>(null); // chosen with "Add from planner"
  const [picking, setPicking] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // A noise topic using less than its limit is good news, so its plan is never questioned.
  const usual = kind === "signal" ? (rhythm?.usualMs ?? null) : null;
  const better = suggestedGoal(totalMin * 60000, usual);
  const valid = title.trim().length > 0 && totalMin > 0 && totalMin <= 24 * 60;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const next: Topic = {
      id: topic?.id ?? uid(),
      title: title.trim(),
      color: kind === "noise" ? NOISE_COLOR : color,
      goalMs: totalMin * 60000,
      kind,
      startedAt: topic?.startedAt ?? null,
    };
    if (plan && planner) planner.onSchedule(plan.id, next);
    else onSave(next);
    onClose();
  };

  /** Fills the form from a planner entry; everything can still be changed before creating. */
  const pick = (p: Plan) => {
    const before = planner ? planTopic(planner.topics, p.id) : undefined;
    setPlan(p);
    setPicking(false);
    setTitle(before?.title ?? p.title);
    setColor(before && before.kind !== "noise" ? before.color : p.color);
    setKind(before?.kind ?? "signal");
    setTotalMin(Math.round((before?.goalMs ?? dayGoal(p, planner?.spent[p.id] ?? 0)) / 60000));
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog" onSubmit={submit} role="dialog" aria-modal aria-label={topic ? "Edit topic" : "Create topic"}>
        <h2>{topic ? "Edit topic" : "Create topic"}</h2>

        {!topic && planner && (
          <div className="from-planner">
            {plan ? (
              <div className="picked">
                <span>
                  From planner: <b>{plan.title}</b>, {leftText(plan, planner.spent[plan.id] ?? 0)}
                </span>
                <button type="button" className="link" onClick={() => setPlan(null)}>
                  Unlink
                </button>
              </div>
            ) : (
              <button type="button" className="btn-ghost" onClick={() => setPicking(!picking)} aria-expanded={picking}>
                <PlannerIcon /> Add from planner
              </button>
            )}
            {picking &&
              (planner.plans.length === 0 ? (
                <p className="usual">
                  The planner is empty.
                  <Link className="link" href={planner.href}>
                    Open planner
                  </Link>
                </p>
              ) : (
                <ul>
                  {planner.plans.map((p) => {
                    const t = planTopic(planner.topics, p.id);
                    const inDay = !!t && !t.archivedAt && !t.hidden;
                    return (
                      <li key={p.id}>
                        <button type="button" onClick={() => pick(p)} disabled={inDay}>
                          <span className="plan-dot" style={{ background: p.color }} />
                          <span>{p.title}</span>
                          <small>{inDay ? "In my day" : leftText(p, planner.spent[p.id] ?? 0)}</small>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ))}
          </div>
        )}

        <label className="field">
          <span>Title</span>
          <input
            ref={titleRef}
            value={title}
            maxLength={50}
            placeholder="e.g. Deep Work"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <DurationField label="Time for the day" value={totalMin} onChange={setTotalMin} maxHours={24} presets={PRESETS}>
          {rhythm && rhythm.of > 0 && (
            <p className="usual">
              {rhythmText(rhythm)}
              {usual != null && ` · usually ${fmtDuration(usual)}`}
              {better != null && (
                <button type="button" className="link" onClick={() => setTotalMin(better / 60000)}>
                  Plan {fmtDuration(better)}
                </button>
              )}
            </p>
          )}
        </DurationField>

        <div className="field">
          <span>Category</span>
          <div className="kind-toggle" role="radiogroup" aria-label="Category">
            {(["signal", "noise"] as const).map((k) => (
              <button
                type="button"
                key={k}
                role="radio"
                aria-checked={kind === k}
                className={`kind-opt ${k}${kind === k ? " on" : ""}`}
                onClick={() => setKind(k)}
              >
                {k === "signal" ? "Signal" : "Noise"}
              </button>
            ))}
          </div>
        </div>

        {kind === "signal" && (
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
        )}

        <div className="actions">
          {topic && (
            <ConfirmInline
              message="Delete topic?"
              onConfirm={() => {
                onDelete(topic.id);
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
          <button type="submit" className="btn-primary submit-btn" disabled={!valid} aria-label={topic ? "Save" : "Create"}>
            <span className="submit-text">{topic ? "Save" : "Create"}</span>
            <span className="submit-tick">
              <CheckIcon size={16} />
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
