"use client";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));

/**
 * Izbor vremena u 24-časovnom obliku (HH:MM), nezavisno od jezika uređaja.
 * Ugrađeno polje type="time" prikazuje AM/PM kod nekih telefona i računara, pa ga ne koristimo.
 */
export default function TimeInput(props: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  /** Razmak minuta u izboru (5 = 00, 05, 10, ...). */
  step?: number;
  small?: boolean;
}) {
  const { value, onChange, label, step = 5 } = props;
  const [h, m] = value ? value.split(":") : ["", ""];
  const mins = Array.from({ length: Math.floor(60 / step) }, (_, i) => String(i * step).padStart(2, "0"));
  if (m && !mins.includes(m)) mins.push(m), mins.sort(); // stara vrijednost koja nije na koraku ostaje biranja

  return (
    <span className={`time24 ${props.small === false ? "" : "time24-sm"}`} role="group" aria-label={label}>
      <select
        className="input"
        aria-label={`${label}: sati`}
        value={h ?? ""}
        onChange={(e) => onChange(e.target.value ? `${e.target.value}:${m || "00"}` : "")}
      >
        <option value="">--</option>
        {HOURS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
      <span aria-hidden>:</span>
      <select
        className="input"
        aria-label={`${label}: minute`}
        value={m ?? ""}
        disabled={!h}
        onChange={(e) => onChange(h ? `${h}:${e.target.value || "00"}` : "")}
      >
        {!h && <option value="">--</option>}
        {mins.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </span>
  );
}
