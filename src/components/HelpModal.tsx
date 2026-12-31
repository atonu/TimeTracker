"use client";

import { useEffect } from "react";
import { BRAND } from "@/lib/brand";

export default function HelpModal({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog help" role="dialog" aria-label="About Tickwell">
        <div className="panel-head">
          <h2>About Tickwell</h2>
          <button className="btn-text" onClick={onClose}>
            Done
          </button>
        </div>

        <p className="help-motto">{BRAND.motto}</p>

        <section>
          <h3>Why it exists</h3>
          <p>
            A day has a limited number of hours, and it is easy to let one thing quietly eat the rest. Tickwell is built
            around one idea: <b>decide how much time each thing deserves, then live inside that budget.</b> It is kept
            deliberately simple, so it never becomes one more thing to manage.
          </p>
        </section>

        <section>
          <h3>How to use it</h3>
          <ol className="help-steps">
            <li>
              <b>Create a topic</b> with a colour and a daily allowance.
            </li>
            <li>
              <b>Press play</b> to count down. The running topic grows and the others step back. Starting a second one asks
              whether to switch or run both.
            </li>
            <li>
              <b>Pause for a break</b> and pick 5, 10 or 15 to be reminded.
            </li>
            <li>
              <b>Hit the limit</b> and the timer stops itself and gets a tick. For a Signal topic, press the tick to keep
              going past it.
            </li>
            <li>
              <b>Read the table</b> to see your days at a glance. Hover a column title to rename, hide or archive.
            </li>
          </ol>
        </section>

        <section>
          <h3>Planner</h3>
          <ol className="help-steps">
            <li>
              <b>Open Planner</b> from the top bar and give the big things a total, such as 30 hours for a book.
            </li>
            <li>
              <b>Add to my day</b> turns one into a topic with a daily time. Or choose <b>Add from planner</b> when you
              create a topic.
            </li>
            <li>
              <b>Hours count down by themselves.</b> Time you track on that topic comes off its hours in the planner.
            </li>
          </ol>
        </section>

        <section>
          <h3>Staying on track</h3>
          <ol className="help-steps">
            <li>
              <b>Does today fit?</b> The line above the cards adds up what is still planned, one topic at a time. Press it
              to set when your day ends.
            </li>
            <li>
              <b>Still on it?</b> A running timer checks in every 25 minutes. Change that, or turn it off, in the same place.
            </li>
            <li>
              <b>Drifted?</b> Say so, or press the small line under any countdown, and take the time off again.
            </li>
            <li>
              <b>Park a thought</b> with the cloud button and get straight back to work. Thoughts stay on this device.
            </li>
            <li>
              <b>Rhythm</b>, at the top of the table, shows how often a topic gets time and how long it usually takes.
            </li>
          </ol>
        </section>

        <section>
          <h3>Goals, Signal and Noise</h3>
          <ol className="help-steps">
            <li>
              <b>Open Goals</b> (the round notes button) and jot your goals for the day, one bullet per line. Press
              Enter for the next one.
            </li>
            <li>
              <b>Add as topics</b> turns every bullet into a 1 hour topic. Goals that already exist are skipped. Notes
              stay on this device.
            </li>
            <li>
              <b>Signal or Noise:</b> mark a topic as Signal (focused work, with a colour of your choice) or Noise (everything
              else, always light gray) when you create or edit it.
            </li>
            <li>
              <b>Scroll down</b> to fold the cards into one row and give the table more room. Scroll back up to
              unfold them.
            </li>
          </ol>
        </section>

        <section>
          <h3>Share and sync</h3>
          <ol className="help-steps">
            <li>
              <b>Every room has its own link.</b> Your address, such as <code>tickwell…/AbC123…</code>, is your room.
              Bookmark it or install the app, and you always come back to it.
            </li>
            <li>
              <b>Press the share button</b> next to the theme button to see the link and a QR code.
            </li>
            <li>
              <b>Copy the link</b> with the Copy button, or <b>scan the QR code</b> with your phone camera to open the
              same room there.
            </li>
            <li>
              <b>Everything stays in sync.</b> Start, pause, edit or archive on one device and the others update within
              a second. The dot on the share button shows the state: green is synced, amber is connecting, red is
              offline (your changes are kept and sent when you are back).
            </li>
            <li>
              <b>There is no login.</b> Anyone with the link can see and change the room, so share it only with people
              you trust.
            </li>
          </ol>
        </section>

        <section>
          <h3>Notifications</h3>
          <ol className="help-steps">
            <li>
              <b>Press the bell</b> and choose Turn on notifications. You can be told when a goal is reached, when a
              break ends, and when a timer is started or paused on another device.
            </li>
            <li>
              <b>iPhone and iPad:</b> notifications only work after you add Tickwell to the Home Screen (iOS 16.4 or
              newer). In Safari tap Share, then Add to Home Screen, and open it from the new icon.
            </li>
            <li>
              <b>Changed your mind?</b> Use Turn off, or Reset in the same window. If the browser blocked Tickwell, allow
              it again in the browser&apos;s site settings.
            </li>
          </ol>
        </section>

        <button className="btn-ghost help-tour" onClick={onTour}>
          Replay the welcome tour
        </button>

        <footer className="help-foot">
          <span>Developed by {BRAND.author}</span>
          <span>
            Visit:{" "}
            <a href={BRAND.site} target="_blank" rel="noopener noreferrer">
              {BRAND.site}
            </a>
          </span>
        </footer>
      </div>
    </div>
  );
}
