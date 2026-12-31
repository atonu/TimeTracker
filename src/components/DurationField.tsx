"use client";

type Props = {
  label: string;
  /** Total minutes. */
  value: number;
  onChange: (minutes: number) => void;
  maxHours: number;
  /** One-tap choices, in minutes. */
  presets: number[];
  children?: React.ReactNode;
};

const clamp = (v: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(v)) || 0));

/** Hours and minutes, with a few one-tap choices. */
export default function DurationField({ label, value, onChange, maxHours, presets, children }: Props) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return (
    <div className="field" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="duration">
        <label>
          <input
            type="number"
            min={0}
            max={maxHours}
            value={hours}
            onChange={(e) => onChange(clamp(e.target.value, maxHours) * 60 + minutes)}
          />
          <small>hours</small>
        </label>
        <label>
          <input type="number" min={0} max={59} value={minutes} onChange={(e) => onChange(hours * 60 + clamp(e.target.value, 59))} />
          <small>min</small>
        </label>
      </div>
      {presets.length > 0 && (
        <div className="chips">
          {presets.map((m) => (
            <button type="button" key={m} className={`chip${m === value ? " on" : ""}`} onClick={() => onChange(m)}>
              {m < 60 ? `${m}m` : `${m / 60}h`}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
