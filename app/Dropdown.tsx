"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type DropItem = { id: string; label: string; sub?: string; thumb: (size: number) => ReactNode };

/** Krug sa početnim slovom imena, dok nema slike. */
export function Avatar({ name, size = 44, src }: { name: string; size?: number; src?: string | null }) {
  return (
    <span
      className="avatar avatar-lg"
      aria-hidden
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        ...(src ? { backgroundImage: `url(${src})`, backgroundSize: "cover", backgroundPosition: "center top", color: "transparent" } : {}),
      }}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Adresa slike frizera, ili null dok je nema. */
export const barberImageSrc = (b: { id: string; imageVersion: number }) =>
  b.imageVersion > 0 ? `/api/barbers/${b.id}/image?v=${b.imageVersion}` : null;

/** Zajednički padajući izbor (frizer, usluga): dugme sa izabranom stavkom i lista sa slikom ili slovom. */
export default function Dropdown(props: {
  items: DropItem[];
  value: string | null;
  onChange: (id: string) => void;
  placeholder: string;
  label: string;
  below?: ReactNode;
}) {
  const { items, value, onChange, placeholder, label, below } = props;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = items.find((s) => s.id === value) ?? null;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent | TouchEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("touchstart", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("touchstart", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="picker" ref={root}>
      <button type="button" className="picker-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen((o) => !o)}>
        {selected ? (
          <>
            {selected.thumb(44)}
            <span className="picker-name">
              {selected.label}
              {selected.sub && <small>{selected.sub}</small>}
            </span>
          </>
        ) : (
          <span className="picker-name picker-ph">{placeholder}</span>
        )}
        <span className="picker-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <ul className="picker-list" role="listbox" aria-label={label}>
          {items.map((it) => (
            <li key={it.id} role="option" aria-selected={it.id === value}>
              <button
                type="button"
                className="picker-opt"
                aria-pressed={it.id === value}
                onClick={() => {
                  onChange(it.id);
                  setOpen(false);
                }}
              >
                {it.thumb(56)}
                <span className="picker-name">
                  {it.label}
                  {it.sub && <small>{it.sub}</small>}
                </span>
                {it.id === value && <span aria-hidden>✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {!open && below}
    </div>
  );
}
