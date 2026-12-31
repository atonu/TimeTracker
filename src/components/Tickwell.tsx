"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { playBurst, playChime, stopSound, unlockAudio } from "@/lib/alarm";
import { COLORS, dayKey, fmtDuration, isRinging, keyToDate, shiftKey, uid, type Topic } from "@/lib/tracker";
import { useAppearance } from "@/lib/useAppearance";
import { useRouter } from "next/navigation";
import { checkDueAt, newRoomId } from "@/lib/room";
import { rhythm, rhythmText } from "@/lib/rhythm";
import { LAST_ROOM_KEY, useTracker } from "@/lib/useTracker";
import AppearancePanel from "./AppearancePanel";
import HelpModal from "./HelpModal";
import Onboarding from "./Onboarding";
import ArchiveDialog from "./ArchiveDialog";
import ColumnLabel from "./ColumnLabel";
import ColumnsPanel from "./ColumnsPanel";
import { AlarmIcon, ArchiveIcon, BrushIcon, CollapseIcon, EyeIcon, ExpandIcon, HelpIcon, PlusIcon, ShareIcon, BellIcon, NotesIcon, ThoughtIcon } from "./icons";
import GoalsDialog from "./GoalsDialog";
import DayDialog, { DayFitPill } from "./DayFit";
import DriftDialog from "./DriftDialog";
import ThoughtsDialog from "./ThoughtsDialog";
import ConfirmModal from "./ConfirmModal";
import ShareDialog from "./ShareDialog";
import { track } from "@/lib/analytics";
import NotificationsDialog from "./NotificationsDialog";
import TopicCard, { EmptyCard } from "./TopicCard";
import TopicDialog from "./TopicDialog";

const MIN_DAYS = 14;
// Two thresholds (hysteresis) so the layout can never flip back and forth while scrolling.
const COMPACT_AFTER = 30;
const TINY_AFTER = 460; // scroll distance of the whole phase: cards go from 85% to 20%
// On phones the middle phase is skipped: the first scroll goes straight to the smallest cards.
const tinyAt = () => (typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches ? COMPACT_AFTER : TINY_AFTER);
const FLY_MS = 320;
const FADE_MS = 260; // cross-fade out
const ENTER_MS = 400; // cross-fade in
const LINGER_MS = 7000; // a paused card stays large this long, so its break prompt can be answered
const UNDO_MS = 10000;
const EYE_MS = 3000; // how long the floating eye button stays

type Modal =
  | { kind: "topic"; topic: Topic | null }
  | { kind: "archives" }
  | { kind: "appearance" }
  | { kind: "columns" }
  | { kind: "help" }
  | { kind: "share" }
  | { kind: "notify" }
  | { kind: "goals" }
  | { kind: "day" }
  | { kind: "thoughts" }
  | { kind: "drift"; id: string }
  | { kind: "confirm"; title: string; message: string; confirmLabel: string; danger?: boolean; altLabel?: string; onAlt?: () => void; onConfirm: () => void }
  | null;

export default function Tickwell({ roomId, demo = false }: { roomId: string; demo?: boolean }) {
  const {
    topics,
    log,
    now,
    hydrated,
    status,
    dayEnd,
    checkIn,
    keepGoing,
    confirm,
    adjust,
    setSettings,
    start,
    pause,
    startBreak,
    clearBreak,
    stopAlarms,
    save,
    hide,
    archive,
    restore,
    remove,
    purgeHistory,
    reset,
    loadDemo,
  } = useTracker(roomId, demo);
  const { theme, setTheme, bg, setBg } = useAppearance();
  const [modal, setModal] = useState<Modal>(null);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [fading, setFading] = useState<Set<string>>(new Set());
  const [entering, setEntering] = useState<Set<string>>(new Set());
  const [tour, setTour] = useState(false);
  useEffect(() => {
    try {
      if (!demo && !localStorage.getItem("timetracker:onboarded")) setTour(true);
    } catch {}
  }, []);
  const endTour = useCallback(() => {
    setTour(false);
    try {
      localStorage.setItem("timetracker:onboarded", "1");
    } catch {}
  }, []);
  const scroller = useRef<HTMLDivElement>(null);
  const sheetScroll = useRef<HTMLDivElement>(null);
  const block = useRef<HTMLDivElement>(null);

  // Dense view (PC only): smaller cards, columns and text. Remembered per browser.
  const [dense, setDense] = useState(false);
  useEffect(() => {
    try {
      setDense(localStorage.getItem("timetracker:dense") === "1");
    } catch {}
  }, []);
  const toggleDense = () => {
    const next = !dense;
    setDense(next);
    try {
      localStorage.setItem("timetracker:dense", next ? "1" : "0");
    } catch {}
  };

  // Floating eye button above the table: shows on hover, stays 5 s, resets on interaction.
  const [eyeOn, setEyeOn] = useState(false);
  const eyeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // In the first phase only one table row peeks out: hovering it shows a scroll hint for 5 seconds.
  const [hint, setHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showHint = () => {
    if (hint || scroller.current?.hasAttribute("data-compact")) return;
    setHint(true);
    hintTimer.current = setTimeout(() => setHint(false), 5000);
  };
  useEffect(() => () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
  }, []);
  const eyeHold = () => {
    if (eyeTimer.current) clearTimeout(eyeTimer.current);
    setEyeOn(true);
  };
  const eyePoke = () => {
    eyeHold();
    eyeTimer.current = setTimeout(() => setEyeOn(false), EYE_MS);
  };
  useEffect(() => () => {
    if (eyeTimer.current) clearTimeout(eyeTimer.current);
  }, []);

  // Page controller. The page does not scroll by itself: wheel, touch and keys are read here.
  // While the cards are shrinking (phases 1 to 3) the history stays still. Only once the cards
  // reach their smallest size (phase 3) does further scrolling move the history rows.
  const phase = useRef(0); // 0 (top) .. TINY_AFTER (cards at 20%)
  useEffect(() => {
    const el = scroller.current;
    const sheet = sheetScroll.current;
    if (!el || !sheet) return;

    // Phase 1 shows the cards wrapped in rows; leaving it glides every card, the top bar and the
    // table to their new places (a FLIP animation: measure, switch, play from the old spot).
    const glide = (change: () => void) => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const topbar = el.querySelector<HTMLElement>(".topbar");
      const sticky = block.current;
      const cards = Array.from(el.querySelectorAll<HTMLElement>(".cards-row .card-cell .card"));
      const from = cards.map((c) => c.getBoundingClientRect());
      const sheetTop = sheet.getBoundingClientRect().top;
      const topH = topbar?.offsetHeight ?? 0;
      const head = el.querySelector<HTMLElement>(".head-row");
      const headTop = head?.getBoundingClientRect().top ?? 0;
      el.setAttribute("data-noanim", "");
      change();
      const to = cards.map((c) => c.getBoundingClientRect());
      const sheetTop2 = sheet.getBoundingClientRect().top;
      const topH2 = topbar?.offsetHeight ?? 0;
      const headTop2 = head?.getBoundingClientRect().top ?? 0;
      el.removeAttribute("data-noanim");
      if (reduce) return;
      el.setAttribute("data-gliding", ""); // lets the cards and column labels travel outside their box
      const opt: KeyframeAnimationOptions = { duration: 600, easing: "cubic-bezier(0.22, 0.8, 0.25, 1)" };
      // Each card first changes size where it stands, then travels to its new place. Its contents
      // fade out while the box resizes and back in on the way, so they never visibly snap.
      const SIZE = 0.45;
      cards.forEach((c, i) => {
        const a = from[i];
        const b = to[i];
        const at = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
        c.animate(
          [
            { transform: at, width: `${a.width}px`, height: `${a.height}px`, offset: 0 },
            { transform: at, width: `${b.width}px`, height: `${b.height}px`, offset: SIZE },
            { transform: "none", width: `${b.width}px`, height: `${b.height}px`, offset: 1 },
          ],
          opt,
        );
        Array.from(c.children).forEach((k) =>
          (k as HTMLElement).animate(
            [
              { opacity: 1, offset: 0 },
              { opacity: 0, offset: 0.2 },
              { opacity: 0, offset: SIZE },
              { opacity: 1, offset: 0.75 },
              { opacity: 1, offset: 1 },
            ],
            { duration: opt.duration as number, easing: "linear" },
          ),
        );
      });
      topbar?.animate([{ height: `${topH}px` }, { height: `${topH2}px` }], opt);
      head?.animate([{ transform: `translateY(${headTop - headTop2}px)` }, { transform: "none" }], opt);
      const last = sheet.animate([{ transform: `translateY(${sheetTop - sheetTop2}px)` }, { transform: "none" }], opt);
      last.finished
        .catch(() => {})
        .then(() => {
          el.removeAttribute("data-gliding");
          if (sticky && el.hasAttribute("data-compact")) sticky.scrollLeft = sheet.scrollLeft;
        });
    };

    const applyPhase = () => {
      const p = phase.current;
      const wantCompact = p >= COMPACT_AFTER;
      const isCompact = el.hasAttribute("data-compact");
      if (wantCompact !== isCompact && el.hasAttribute("data-ready")) {
        glide(() => {
          if (wantCompact) el.setAttribute("data-compact", "");
          else el.removeAttribute("data-compact");
          if (block.current) block.current.scrollLeft = wantCompact ? sheet.scrollLeft : 0;
          if (block.current && wantCompact) block.current.scrollTop = 0;
        });
      } else if (wantCompact !== isCompact) {
        if (wantCompact) el.setAttribute("data-compact", "");
        else el.removeAttribute("data-compact");
      }
      if (p >= tinyAt()) el.setAttribute("data-tiny", "");
      else el.removeAttribute("data-tiny");
    };

    const move = (dy: number, dx: number) => {
      if (dx && el.hasAttribute("data-compact")) { // no sideways scrolling in the first phase
        sheet.scrollLeft += dx;
        if (block.current) block.current.scrollLeft = sheet.scrollLeft; // cards line up with the columns
      }
      // Phase 1 with many cards: the wrapped rows scroll inside their own block first.
      const b = block.current?.querySelector<HTMLElement>(".cards-row") ?? null;
      if (b && !el.hasAttribute("data-compact") && b.scrollHeight > b.clientHeight + 1) {
        if (dy > 0 && b.scrollTop + b.clientHeight < b.scrollHeight - 1) {
          b.scrollTop += dy;
          return;
        }
        if (dy < 0 && b.scrollTop > 0) {
          b.scrollTop += dy;
          return;
        }
      }
      if (dy > 0) {
        if (phase.current < tinyAt()) {
          phase.current = Math.min(tinyAt(), phase.current + dy);
          applyPhase();
        } else {
          sheet.scrollTop += dy;
        }
      } else if (dy < 0) {
        if (sheet.scrollTop > 0) {
          sheet.scrollTop += dy; // the history goes back first
        } else {
          phase.current = Math.max(0, phase.current + dy);
          applyPhase();
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom keeps working
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (e.shiftKey) {
        // Shift + wheel means sideways. Windows reports it on deltaY, so use whichever axis moved.
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        move(0, d * k);
        return;
      }
      move(e.deltaY * k, e.deltaX * k);
    };

    let tx = 0;
    let ty = 0;
    const onTouchStart = (e: TouchEvent) => {
      tx = e.touches[0].clientX;
      ty = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return; // two fingers = pinch-zoom, leave it to the browser
      e.preventDefault();
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      move(ty - y, tx - x); // a finger moving up scrolls down
      tx = x;
      ty = y;
    };

    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const step = el.clientHeight * 0.6;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") move(step, 0);
      else if (e.key === "ArrowUp" || e.key === "PageUp") move(-step, 0);
      else if (e.key === "ArrowRight") move(0, 60);
      else if (e.key === "ArrowLeft") move(0, -60);
      else return;
      e.preventDefault();
    };

    // The history has its own scrollbars. Before phase 3 the table must not move, so a dragged
    // scrollbar is held at the top; the cards line up with the columns sideways.
    const onSheetScroll = () => {
      if (phase.current < tinyAt() && sheet.scrollTop > 0) sheet.scrollTop = 0;
      if (block.current) block.current.scrollLeft = sheet.scrollLeft;
    };
    sheet.addEventListener("scroll", onSheetScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("keydown", onKey);
    applyPhase();
    const ready = requestAnimationFrame(() => el.setAttribute("data-ready", ""));
    return () => {
      cancelAnimationFrame(ready);
      sheet.removeEventListener("scroll", onSheetScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
    };
  }, [hydrated]);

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
  // The first load only records what is already done, so opening the app stays silent.
  const doneBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    const key = dayKey(now);
    const doneNow = new Set(
      topics.filter((t) => !t.archivedAt && (log[key]?.[t.id] ?? 0) >= t.goalMs && t.goalMs > 0).map((t) => t.id),
    );
    if (doneBefore.current) {
      for (const id of doneNow) if (!doneBefore.current.has(id)) playChime();
    }
    doneBefore.current = doneNow;
  }, [log, topics, now]);

  const ringingCount = topics.filter((t) => isRinging(t, now)).length;
  const stopAll = () => {
    stopSound();
    stopAlarms();
  };

  /** Flies the card away first, then applies the change so everything re-aligns. */
  const flyAway = useCallback((id: string, action: () => void) => {
    setLeaving((s) => new Set(s).add(id));
    setTimeout(() => {
      action();
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }, FLY_MS);
  }, []);

  const withId = (set: Set<string>, id: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(id);
    else n.delete(id);
    return n;
  };

  /** Fades the card and its column out, applies the change, then fades the column in at its new place. */
  const crossfade = useCallback((id: string, action: () => void) => {
    setFading((s) => withId(s, id, true));
    setTimeout(() => {
      action();
      setFading((s) => withId(s, id, false));
      setEntering((s) => withId(s, id, true));
      setTimeout(() => setEntering((s) => withId(s, id, false)), ENTER_MS);
    }, FADE_MS);
  }, []);

  /** Applies a change that makes a column appear, fading it in. */
  const reveal = useCallback((id: string, action: () => void) => {
    action();
    setEntering((s) => withId(s, id, true));
    setTimeout(() => setEntering((s) => withId(s, id, false)), ENTER_MS);
  }, []);

  const fx = (id: string) => (fading.has(id) ? " fading" : "") + (entering.has(id) ? " entering" : "");

  const today = dayKey(now);

  const activeAll = useMemo(() => topics.filter((t) => !t.archivedAt), [topics]);
  // Hiding a topic hides its card and its column.
  const active = useMemo(() => activeAll.filter((t) => !t.hidden), [activeAll]);
  // Archived (and deleted) topics keep a column at the end, oldest archive first.
  const inactive = useMemo(
    () => topics.filter((t) => t.archivedAt).sort((a, b) => (a.archivedAt ?? 0) - (b.archivedAt ?? 0)),
    [topics],
  );
  const archivedList = useMemo(() => inactive.filter((t) => !t.deleted), [inactive]);
  const cols = useMemo(() => [...active, ...inactive.filter((t) => !t.hidden)], [active, inactive]);
  const allColumns = useMemo(() => [...activeAll, ...inactive], [activeAll, inactive]);
  const n = cols.length;

  const days = useMemo(() => {
    // Days are calendar keys in the room's time zone, so everybody sees the same table.
    const keys = Object.keys(log).sort();
    const floor = shiftKey(today, -(MIN_DAYS - 1));
    const stop = keys.length && keys[0] < floor ? keys[0] : floor;
    const out: { key: string; date: Date }[] = [];
    for (let key = today; key >= stop; key = shiftKey(key, -1)) out.push({ key, date: keyToDate(key) });
    return out;
  }, [log, today]);

  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const row of Object.values(log)) for (const [id, ms] of Object.entries(row)) t[id] = (t[id] ?? 0) + ms;
    return t;
  }, [log]);

  const close = useCallback(() => setModal(null), []);

  // ---------- One Now card ----------
  const running = useMemo(
    () => activeAll.filter((t) => t.startedAt != null).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0)),
    [activeAll],
  );
  // The large card: what was started last, else what is on a break, else what was just paused.
  const lastNow = useRef<{ id: string; at: number } | null>(null);
  const runningNow = running.find((t) => !t.hidden);
  if (runningNow) lastNow.current = { id: runningNow.id, at: now };
  const lingering = lastNow.current && now - lastNow.current.at < LINGER_MS ? lastNow.current.id : null;
  const nowId = runningNow?.id ?? active.find((t) => t.breakUntil != null)?.id ?? active.find((t) => t.id === lingering)?.id ?? null;

  // When the large card changes, every card glides from where it was (first phase only; later phases do not move).
  const cells = useRef(new Map<string, DOMRect>());
  const shownNow = useRef(nowId);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const changed = shownNow.current !== nowId;
    shownNow.current = nowId;
    const still =
      el.hasAttribute("data-compact") ||
      el.hasAttribute("data-gliding") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, DOMRect>();
    el.querySelectorAll<HTMLElement>(".cards-row .card-cell[data-id]").forEach((c) => {
      const id = c.dataset.id as string;
      const to = c.getBoundingClientRect();
      next.set(id, to);
      const from = cells.current.get(id);
      if (!changed || still || !from) return;
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 420,
        easing: "cubic-bezier(0.22, 0.8, 0.25, 1)",
      });
    });
    cells.current = next;
  });

  /** Starting a second timer asks first: attention is on one thing at a time unless chosen otherwise. */
  const begin = (t: Topic) => {
    const others = running.filter((x) => x.id !== t.id);
    if (!others.length) return start(t.id);
    const names = others.map((x) => x.title).join(", ");
    setModal({
      kind: "confirm",
      title: `Switch to ${t.title}?`,
      message: `${names} ${others.length > 1 ? "are" : "is"} running. Switching pauses ${others.length > 1 ? "them" : "it"} and keeps the time.`,
      confirmLabel: "Switch",
      altLabel: others.length > 1 ? "Run all" : "Run both",
      onAlt: () => start(t.id),
      onConfirm: () => {
        others.forEach((x) => pause(x.id));
        start(t.id);
      },
    });
  };

  // ---------- Drift rescue ----------
  const due = running.find((t) => {
    const at = checkDueAt({ checkIn }, t);
    return at != null && now >= at;
  });
  const dueKey = due ? `${due.id}:${checkDueAt({ checkIn }, due)}` : "";
  useEffect(() => {
    if (!dueKey) return;
    playChime();
    const before = document.title;
    return () => {
      document.title = before;
    };
  }, [dueKey]);
  // Another tab is probably in front: say it in this tab's title too. Repeated, because Next may set its own title late.
  useEffect(() => {
    if (due) document.title = `Still on ${due.title}?`;
  }, [due, now]);

  const [undo, setUndo] = useState<{ id: string; title: string; ms: number } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const applyDrift = (t: Topic, ms: number, then: "go" | "stop" | "none") => {
    if (ms > 0) {
      adjust(t.id, -ms);
      setUndo({ id: t.id, title: t.title, ms });
    }
    if (then === "stop") pause(t.id);
    else if (then === "go") {
      if (t.startedAt != null) confirm(t.id);
      else {
        const others = running.filter((x) => x.id !== t.id);
        others.forEach((x) => pause(x.id));
        keepGoing(t.id);
      }
    }
    close();
  };

  const addThoughtTopic = (text: string) => {
    const title = text.trim().slice(0, 50);
    const same = (x: Topic) => !x.deleted && x.title.toLowerCase() === title.toLowerCase();
    if (topics.length >= 100 || topics.some(same)) return false;
    save({ id: uid(), title, color: COLORS[topics.length % COLORS.length], goalMs: 30 * 60000, kind: "signal", startedAt: null });
    return true;
  };

  // ---------- Kind feedback ----------
  const rhythms = useMemo(() => new Map(cols.map((t) => [t.id, rhythm(log, t.id, today)])), [cols, log, today]);

  const create = () => setModal({ kind: "topic", topic: null });

  /** Goals notepad: one signal topic of 1 hour per new entry. Returns how many were added. */
  const addGoalTopics = (titles: string[]) => {
    const room = Math.max(0, 100 - topics.length);
    const list = titles.slice(0, room);
    list.forEach((title, i) =>
      save({ id: uid(), title, color: COLORS[(topics.length + i) % COLORS.length], goalMs: 3600e3, kind: "signal", startedAt: null }),
    );
    if (list.length) track("goals_added_as_topics");
    return list.length;
  };

  // "Create" in the header: a new topic here, or a brand-new room with its own link.
  const router = useRouter();
  const [createMenu, setCreateMenu] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!createMenu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCreateMenu(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [createMenu]);
  const createNewRoom = () => {
    const id = newRoomId();
    try {
      localStorage.setItem(LAST_ROOM_KEY, id);
    } catch {}
    setCreateMenu(null);
    track("room_created");
    router.push(`/${id}`);
  };

  // Removing a card that is still on screen flies it away before the layout changes.
  const archiveTopic = (t: Topic) => (t.archivedAt ? archive(t.id) : crossfade(t.id, () => archive(t.id)));
  const restoreTopic = (t: Topic) => crossfade(t.id, () => restore(t.id));
  const setHidden = (t: Topic, hidden: boolean) =>
    hidden ? crossfade(t.id, () => hide(t.id, true)) : reveal(t.id, () => hide(t.id, false));
  const deleteTopic = (t: Topic) => (t.archivedAt ? remove(t.id) : flyAway(t.id, () => remove(t.id)));

  const dateLabel = (key: string, date: Date) => {
    const yesterday = shiftKey(today, -1);
    const main =
      key === today
        ? "Today"
        : key === yesterday
          ? "Yesterday"
          : date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const sub =
      key === today || key === yesterday
        ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
        : date.toLocaleDateString("en-GB", { weekday: "long" }) +
          (date.getFullYear() !== Number(today.slice(0, 4)) ? ` · ${date.getFullYear()}` : "");
    return { main, sub };
  };

  const driftTopic = modal?.kind === "drift" ? topics.find((t) => t.id === modal.id) : undefined;

  /** One day of the history table. */
  const dayRow = ({ key, date }: { key: string; date: Date }) => {
    const { main, sub } = dateLabel(key, date);
    return (
      <div className={`grid row${key === today ? " today" : ""}`} key={key}>
        <div className="date-cell">
          <b>{main}</b>
          <small>{sub}</small>
        </div>
        <div />
        {n === 0 ? (
          <div className="cell dim first last">—</div>
        ) : (
          cols.map((t, i) => {
            const ms = log[key]?.[t.id] ?? 0;
            const dim = Math.round(ms / 60000) <= 0;
            return (
              <div
                className={`cell${edge(i)}${dim ? " dim" : ""}${t.archivedAt ? " archived" : ""}${fx(t.id)}`}
                key={t.id}
              >
                {t.hidden ? "" : fmtDuration(ms)}
              </div>
            );
          })
        )}
        <div />
      </div>
    );
  };

  /** first / last data column get no outer border */
  const edge = (i: number) => (i === 0 ? " first" : "") + (i === n - 1 ? " last" : "");

  return (
    <>
      <div className={`bg-art art-${bg}`} aria-hidden />

      <div className="scroller" ref={scroller} data-dense={dense ? "" : undefined}>
        <header className="topbar">
          <div className="brand">
            <span className="brand-dot" />
            Tickwell
            <time>
              <span className="d-long">
                {new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
              </span>
              <span className="d-short">
                {new Date(now).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
              </span>
            </time>
          </div>
          <div className="topbar-actions">
            <button
              className="btn-ghost icon-only"
              onClick={() => setModal({ kind: "appearance" })}
              aria-label="Themes"
              title="Themes"
            >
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
            <button
              className="btn-ghost icon-only"
              onClick={() => setModal({ kind: "help" })}
              aria-label="Help"
              title="Help"
            >
              <HelpIcon />
            </button>
            <button
              className="btn-ghost icon-only"
              onClick={() => setModal({ kind: "columns" })}
              aria-label="Visible columns"
              title="Visible columns"
            >
              <EyeIcon />
            </button>
            <button className="btn-ghost" onClick={() => setModal({ kind: "archives" })} aria-label="Archives" title="Archives">
              <ArchiveIcon /> <span className="btn-label">Archives</span>
              {archivedList.length > 0 && <span className="count">{archivedList.length}</span>}
            </button>
            <button
              className="btn-primary"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setCreateMenu((m) => (m ? null : { top: r.bottom + 8, right: window.innerWidth - r.right }));
              }}
              aria-haspopup="menu"
              aria-expanded={createMenu != null}
              aria-label="Create"
            >
              <PlusIcon size={16} /> <span className="btn-label">Create</span>
            </button>
          </div>
        </header>

        {hydrated && (
          <div className="board" style={{ ["--n" as string]: Math.max(n, 1) }}>
            {/* Sticky block: the timer cards and the column labels */}
            <button className="goals-fab" onClick={() => setModal({ kind: "goals" })} aria-label="Goals" title="Goals">
              <NotesIcon size={20} />
              <span>Goals</span>
            </button>
            {active.length > 0 && (
              <DayFitPill topics={active} spent={log[today] ?? {}} now={now} dayEnd={dayEnd} onOpen={() => setModal({ kind: "day" })} />
            )}
            <div className="sticky-top" ref={block}>
              <div className={`grid cards-row${runningNow ? " focusing" : ""}`}>
                <div className="corner">
                  <button className="goals-card" onClick={() => setModal({ kind: "goals" })} aria-label="Goals" title="Goals">
                    <NotesIcon size={20} />
                    <span>Goals</span>
                  </button>
                </div>
                <div />
                {active.length === 0 ? (
                  <div className="card-cell">
                    <EmptyCard onCreate={create} />
                  </div>
                ) : (
                  active.map((t) => (
                    <div
                      className={`card-cell${leaving.has(t.id) ? " leaving" : ""}${fx(t.id)}${t.id === nowId ? " now" : ""}${t.startedAt != null ? " on" : ""}`}
                      key={t.id}
                      data-id={t.id}
                    >
                      <TopicCard
                        topic={t}
                        now={now}
                        spentMs={log[today]?.[t.id] ?? 0}
                        onSetBreak={(m) => startBreak(t.id, m)}
                        onStopAlarm={() => {
                          stopSound();
                          clearBreak(t.id);
                        }}
                        onToggle={() => (t.startedAt != null ? pause(t.id) : begin(t))}
                        onFixTime={() => setModal({ kind: "drift", id: t.id })}
                        onEdit={() => setModal({ kind: "topic", topic: t })}
                        onCreate={create}
                        onArchive={() => archiveTopic(t)}
                        onReset={() =>
                          setModal({
                            kind: "confirm",
                            title: "Reset topic?",
                            message: `This stops the timer on "${t.title}" and erases all of its recorded history. This can't be undone.`,
                            confirmLabel: "Reset",
                            danger: true,
                            onConfirm: () => reset(t.id),
                          })
                        }
                      />
                    </div>
                  ))
                )}
                <div />
              </div>

              <div className="eye-rail">
                <button
                  className={`eye-float${eyeOn ? " on" : ""}`}
                  onMouseEnter={eyeHold}
                  onMouseLeave={eyePoke}
                  onClick={() => {
                    eyePoke();
                    setModal({ kind: "columns" });
                  }}
                  aria-label="Show or hide columns"
                  title="Show or hide columns"
                  tabIndex={eyeOn ? 0 : -1}
                >
                  <EyeIcon />
                </button>
              </div>
              <div
                className="grid head-row"
                onMouseEnter={eyeHold} // stays while the cursor is on the header row
                onMouseLeave={eyePoke}
                onPointerUp={(e) => e.pointerType === "touch" && eyePoke()} // touch has no hover
              >
                <div className="date-cell">History</div>
                <div />
                {n === 0 ? (
                  <div className="hint">
                    Just looking around?
                    <button className="link" onClick={loadDemo}>
                      Load demo data
                    </button>
                  </div>
                ) : (
                  cols.map((t, i) => (
                    <div className={`label-cell${edge(i)}${fx(t.id)}`} key={t.id}>
                      <ColumnLabel
                        topic={t}
                        onRename={(title) => save({ ...t, title })}
                        onToggleHidden={() => setHidden(t, !t.hidden)}
                        onArchive={() => archiveTopic(t)}
                        onRestore={() => restoreTopic(t)}
                        onDelete={() => deleteTopic(t)}
                        onPurge={() => purgeHistory(t.id)}
                      />
                    </div>
                  ))
                )}
                <div />
              </div>
            </div>

            {hint && (
              <div className="scroll-hint" aria-hidden>
                <span className="hint-chevs">
                  <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" /></svg>
                  <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" /></svg>
                </span>
                Scroll
                <span className="hint-chevs">
                  <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" /></svg>
                  <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" /></svg>
                </span>
              </div>
            )}

            {/* History: scrolled by the page controller, not the browser */}
            <div className="sheet-scroll" ref={sheetScroll} onPointerEnter={showHint}>
              <div className="sheet">
                {n > 0 && (
                  <div className="grid row total-row">
                    <div className="date-cell">
                      <b>All time</b>
                      <small>Total hours</small>
                    </div>
                    <div />
                    {cols.map((t, i) => (
                      <div className={`cell${edge(i)}${t.archivedAt ? " archived" : ""}${fx(t.id)}`} key={t.id}>
                        {t.hidden ? "" : fmtDuration(totals[t.id] ?? 0)}
                      </div>
                    ))}
                    <div />
                  </div>
                )}
                {n > 0 && cols.some((t) => rhythms.get(t.id)?.of) && (
                  <div className="grid row rhythm-row">
                    <div className="date-cell">
                      <b>Rhythm</b>
                      <small>Lately</small>
                    </div>
                    <div />
                    {cols.map((t, i) => {
                      const r = rhythms.get(t.id);
                      const quiet = t.hidden || t.archivedAt || !r?.of;
                      return (
                        <div className={`cell${edge(i)}${quiet ? " dim" : ""}${fx(t.id)}`} key={t.id}>
                          {!quiet && r && (
                            <span>
                              {rhythmText(r)}
                              {r.usualMs != null && t.kind !== "noise" && (
                                <small>
                                  <i>planned {fmtDuration(t.goalMs)}, </i>usually {fmtDuration(r.usualMs)}
                                </small>
                              )}
                            </span>
                          )}
                        </div>
                      );
                    })}
                    <div />
                  </div>
                )}
                {days.map(dayRow)}
              </div>
            </div>
          </div>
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
      {/* Fixed to the screen, outside the scroller, so it never moves with the layout */}
      {hydrated && (
        <div className="dense-rail-fixed">
                <button
                  className="dense-toggle"
                  onClick={toggleDense}
                  aria-pressed={dense}
                  aria-label={dense ? "Normal size" : "Compact size"}
                  title={dense ? "Normal size" : "Compact size"}
                >
                  {dense ? <CollapseIcon /> : <ExpandIcon />}
                </button>
        </div>
      )}

      {hydrated && (
        <button className="thought-fab" onClick={() => setModal({ kind: "thoughts" })} aria-label="Park a thought" title="Park a thought">
          <ThoughtIcon size={20} />
        </button>
      )}
      {due && !modal && !tour ? (
        <div className="nudge" role="alertdialog" aria-label={`Still on ${due.title}?`}>
          <b>Still on {due.title}?</b>
          <span className="nudge-actions">
            <button className="btn-ghost" onClick={() => setModal({ kind: "drift", id: due.id })}>
              I drifted
            </button>
            <button className="btn-primary" onClick={() => confirm(due.id)}>
              Yes
            </button>
          </span>
        </div>
      ) : (
        undo &&
        !modal && (
          <div className="nudge" role="status">
            <span>
              Took {fmtDuration(undo.ms)} off {undo.title}
            </span>
            <button
              className="btn-ghost"
              onClick={() => {
                adjust(undo.id, undo.ms);
                setUndo(null);
              }}
            >
              Undo
            </button>
          </div>
        )
      )}

      {/* Outside the scroller: fixed positioning must not be trapped by its containment */}
      {modal?.kind === "topic" && (
        <TopicDialog
          topic={modal.topic}
          rhythm={modal.topic ? rhythm(log, modal.topic.id, today) : null}
          onSave={save}
          onDelete={(id) => {
            const t = topics.find((x) => x.id === id);
            if (t) deleteTopic(t);
          }}
          onClose={close}
        />
      )}
      {modal?.kind === "archives" && (
        <ArchiveDialog
          archived={archivedList}
          onRestore={(id) => {
            const t = topics.find((x) => x.id === id);
            if (t) restoreTopic(t);
            else restore(id);
          }}
          onDelete={remove}
          onClose={close}
        />
      )}
      {modal?.kind === "columns" && (
        <ColumnsPanel
          topics={allColumns}
          onToggle={(t) => setHidden(t, !t.hidden)}
          onShowAll={() => allColumns.filter((t) => t.hidden).forEach((t) => setHidden(t, false))}
          onClose={close}
        />
      )}
      {createMenu && (
        <div className="menu-backdrop" onMouseDown={() => setCreateMenu(null)}>
          <div
            className="create-menu"
            role="menu"
            style={{ top: createMenu.top, right: createMenu.right }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              role="menuitem"
              onClick={() => {
                setCreateMenu(null);
                create();
              }}
            >
              <PlusIcon size={14} />
              <span>
                Create Topic<small>Add a topic to this room</small>
              </span>
            </button>
            <button role="menuitem" onClick={createNewRoom}>
              <PlusIcon size={14} />
              <span>
                Create New<small>Start a fresh room with a new link</small>
              </span>
            </button>
          </div>
        </div>
      )}
      {modal?.kind === "confirm" && (
        <ConfirmModal
          title={modal.title}
          message={modal.message}
          confirmLabel={modal.confirmLabel}
          danger={modal.danger}
          altLabel={modal.altLabel}
          onAlt={() => {
            modal.onAlt?.();
            close();
          }}
          onConfirm={() => {
            modal.onConfirm();
            close();
          }}
          onCancel={close}
        />
      )}
      {modal?.kind === "goals" && (
        <GoalsDialog
          roomId={demo ? "demo" : roomId}
          existing={topics.filter((t) => !t.deleted).map((t) => t.title)}
          onAdd={addGoalTopics}
          onClose={close}
        />
      )}
      {modal?.kind === "day" && (
        <DayDialog
          topics={active}
          spent={log[today] ?? {}}
          now={now}
          dayEnd={dayEnd}
          checkIn={checkIn}
          onChange={setSettings}
          onClose={close}
        />
      )}
      {modal?.kind === "thoughts" && (
        <ThoughtsDialog roomId={demo ? "demo" : roomId} onAddTopic={addThoughtTopic} onClose={close} />
      )}
      {driftTopic && (
        <DriftDialog
          key={driftTopic.id}
          topic={driftTopic}
          spentMs={log[today]?.[driftTopic.id] ?? 0}
          sinceCheckMs={Math.max(0, now - (checkDueAt({ checkIn }, driftTopic) ?? now))}
          onApply={(ms, then) => applyDrift(driftTopic, ms, then)}
          onClose={close}
        />
      )}
      {!demo && modal?.kind === "notify" && <NotificationsDialog roomId={roomId} onClose={close} />}
      {!demo && modal?.kind === "share" && (
        <ShareDialog url={`${window.location.origin}/${roomId}`} status={status} onClose={close} />
      )}
      {modal?.kind === "help" && (
        <HelpModal
          onClose={close}
          onTour={() => {
            close();
            setTour(true);
          }}
        />
      )}
      {tour && hydrated && <Onboarding onClose={endTour} />}
      {modal?.kind === "appearance" && (
        <AppearancePanel theme={theme} bg={bg} onTheme={setTheme} onBg={setBg} onClose={close} />
      )}
    </>
  );
}
