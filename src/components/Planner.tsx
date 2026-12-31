"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { track } from "@/lib/analytics";
import { inkOn, leftText } from "@/lib/planner";
import { MAX_PLANS, MAX_TOPICS, planTopic, type Plan } from "@/lib/room";
import { COLORS, fmtGoal } from "@/lib/tracker";
import { useAppearance } from "@/lib/useAppearance";
import { useSounds } from "@/lib/useSounds";
import { useTracker } from "@/lib/useTracker";
import AppearancePanel from "./AppearancePanel";
import HelpModal from "./HelpModal";
import { AlarmIcon, BellIcon, BrushIcon, CheckIcon, HelpIcon, PencilIcon, PlusIcon, ShareIcon } from "./icons";
import NotificationsDialog from "./NotificationsDialog";
import Onboarding from "./Onboarding";
import PlanDialog from "./PlanDialog";
import ScheduleDialog from "./ScheduleDialog";
import ShareDialog from "./ShareDialog";

type Modal =
  | { kind: "edit"; plan: Plan | null }
  | { kind: "schedule"; plan: Plan }
  | { kind: "appearance" | "share" | "notify" | "help" | "tour" }
  | null;

/** Everything that takes more than a day: how many hours it gets, and how many are left. */
export default function Planner({ roomId }: { roomId: string }) {
  const { topics, plans, spentOnPlan, log, now, hydrated, status, savePlan, removePlan, schedule, stopAlarms } = useTracker(roomId);
  const { theme, setTheme, bg, setBg } = useAppearance();
  const { ringingCount, stopAll } = useSounds({ topics, log, now, hydrated, stopAlarms });
  const [modal, setModal] = useState<Modal>(null);
  const close = useCallback(() => setModal(null), []);

  const room = `/${roomId}`;
  const add = () => setModal({ kind: "edit", plan: null });
  const leftMs = plans.reduce((sum, p) => sum + Math.max(0, p.totalMs - (spentOnPlan[p.id] ?? 0)), 0);

  return (
    <>
      <div className={`bg-art art-${bg}`} aria-hidden />
      <div className="planner">
        <header className="topbar">
          <Link className="brand" href={room} title="Back to my day">
            <span className="brand-dot" />
            <span>Tickwell</span>
          </Link>
          <div className="topbar-actions">
            <button className="btn-ghost icon-only" onClick={() => setModal({ kind: "appearance" })} aria-label="Themes" title="Themes">
              <BrushIcon />
            </button>
            <button
              className="btn-ghost icon-only"
              onClick={() => {
                track("share_opened");
                setModal({ kind: "share" });
              }}
              aria-label="Share this room"
              title="Share"
            >
              <ShareIcon />
            </button>
            <button
              className="btn-ghost icon-only"
              onClick={() => {
                track("notifications_opened");
                setModal({ kind: "notify" });
              }}
              aria-label="Notifications"
              title="Notifications"
            >
              <BellIcon />
            </button>
            <button className="btn-ghost icon-only" onClick={() => setModal({ kind: "help" })} aria-label="Help" title="Help">
              <HelpIcon />
            </button>
            <Link className="btn-ghost" href={room}>
              My day
            </Link>
            <button className="btn-primary" onClick={add} disabled={!hydrated || plans.length >= MAX_PLANS} aria-label="Add to planner">
              <PlusIcon size={16} /> <span className="btn-label">Add</span>
            </button>
          </div>
        </header>

        {hydrated && (
          <main className="planner-main">
            <div className="planner-head">
              <h1>Planner</h1>
              {plans.length > 0 && <span>{fmtGoal(leftMs)} left in total</span>}
            </div>

            {plans.length === 0 ? (
              <div className="planner-empty">
                <p>Give the big things a number of hours, like 30 for a book or 12 for a course. Then add them to your day, bit by bit.</p>
                <button className="btn-primary" onClick={add}>
                  <PlusIcon size={16} /> Add the first one
                </button>
              </div>
            ) : (
              <ul className="plan-list">
                {plans.map((p) => {
                  const spent = spentOnPlan[p.id] ?? 0;
                  const topic = planTopic(topics, p.id);
                  const inDay = !!topic && !topic.archivedAt && !topic.hidden;
                  const running = topics.some((t) => t.planId === p.id && t.startedAt != null);
                  const full = !topic && topics.length >= MAX_TOPICS;
                  return (
                    <li className="plan" key={p.id} style={{ background: p.color, ["--on" as string]: inkOn(p.color) }}>
                      <div className="plan-top">
                        <h2 title={p.title}>{p.title}</h2>
                        <button className="icon-btn" onClick={() => setModal({ kind: "edit", plan: p })} aria-label={`Edit ${p.title}`} title="Edit">
                          <PencilIcon />
                        </button>
                      </div>
                      {inDay ? (
                        <Link className="btn-ghost plan-go" href={room} title="Open my day">
                          <CheckIcon size={14} /> In my day
                        </Link>
                      ) : (
                        <button
                          className="btn-ghost plan-go"
                          onClick={() => setModal({ kind: "schedule", plan: p })}
                          disabled={full}
                          title={full ? "This room already has 100 topics" : undefined}
                        >
                          <PlusIcon size={14} /> Add to my day
                        </button>
                      )}
                      <div className="plan-left">{leftText(p, spent)}</div>
                      <div className="plan-bar" aria-hidden>
                        <i style={{ width: `${Math.min(100, (spent / p.totalMs) * 100)}%` }} />
                      </div>
                      <small className="plan-note">
                        {fmtGoal(Math.floor(spent / 60000) * 60000)} of {fmtGoal(p.totalMs)} done{running && " · running"}
                      </small>
                    </li>
                  );
                })}
              </ul>
            )}
          </main>
        )}
      </div>

      {ringingCount > 0 && (
        <button className="stop-all" onClick={stopAll}>
          <span className="ring-icon">
            <AlarmIcon size={16} />
          </span>
          <span className="btn-label">Stop alarm{ringingCount > 1 ? "s" : ""}</span>
        </button>
      )}

      {modal?.kind === "appearance" && <AppearancePanel theme={theme} bg={bg} onTheme={setTheme} onBg={setBg} onClose={close} />}
      {/* the link of the room itself: it opens the day, with the planner one press away */}
      {modal?.kind === "share" && <ShareDialog url={`${window.location.origin}${room}`} status={status} onClose={close} />}
      {modal?.kind === "notify" && <NotificationsDialog roomId={roomId} onClose={close} />}
      {modal?.kind === "help" && <HelpModal onClose={close} onTour={() => setModal({ kind: "tour" })} />}
      {modal?.kind === "tour" && <Onboarding onClose={close} />}
      {modal?.kind === "edit" && (
        <PlanDialog plan={modal.plan} color={COLORS[(plans.length + 1) % COLORS.length]} onSave={savePlan} onDelete={removePlan} onClose={close} />
      )}
      {modal?.kind === "schedule" && (
        <ScheduleDialog
          plan={modal.plan}
          spentMs={spentOnPlan[modal.plan.id] ?? 0}
          topic={planTopic(topics, modal.plan.id)}
          onAdd={(t) => schedule(modal.plan.id, t)}
          onClose={close}
        />
      )}
    </>
  );
}
