"use client";

import { useEffect, useRef, useState } from "react";
import { ThoughtIcon } from "./icons";

type Thought = { id: string; text: string };
type Props = {
  roomId: string;
  /** Turns a thought into a topic. Returns false when there is no room for one or it already exists. */
  onAddTopic: (title: string) => boolean;
  onClose: () => void;
};

const key = (roomId: string) => `tickwell:thoughts:${roomId}`;

function load(roomId: string): Thought[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(roomId)) || "null");
    if (Array.isArray(v)) return v.filter((x) => typeof x?.id === "string" && typeof x?.text === "string");
  } catch {}
  return [];
}

/** A place to drop a stray thought and get straight back to work. Enter saves it and closes. */
export default function ThoughtsDialog({ roomId, onAddTopic, onClose }: Props) {
  const [list, setList] = useState<Thought[]>(() => load(roomId));
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** Saves the list. Returns false when the browser refused, so nothing is lost silently. */
  const store = (next: Thought[]) => {
    try {
      localStorage.setItem(key(roomId), JSON.stringify(next));
    } catch {
      setNote("This browser would not save it");
      return false;
    }
    setList(next);
    return true;
  };

  const park = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (store([{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text: t }, ...load(roomId)])) onClose();
  };
  const drop = (id: string) => store(load(roomId).filter((x) => x.id !== id));

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog thoughts" onSubmit={park} role="dialog" aria-modal aria-label="Park a thought">
        <h2>
          <ThoughtIcon size={18} /> Park a thought
        </h2>
        <div className="thought-new">
          <input
            ref={input}
            value={text}
            maxLength={200}
            placeholder="It'll be here later"
            aria-label="Thought"
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={!text.trim()}>
            Park it
          </button>
        </div>

        {list.length > 0 && (
          <ul className="thought-list">
            {list.map((t) => (
              <li key={t.id}>
                <span>{t.text}</span>
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => (onAddTopic(t.text) ? drop(t.id) : setNote("That topic is already there"))}
                >
                  Make topic
                </button>
                <button type="button" className="btn-text" onClick={() => drop(t.id)} aria-label={`Done with: ${t.text}`}>
                  Done
                </button>
              </li>
            ))}
          </ul>
        )}
        <small className="field-hint" role="status">
          {note || "Kept on this device only."}
        </small>
      </form>
    </div>
  );
}
