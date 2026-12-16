"use client";

import { useEffect, useRef, useState } from "react";

export type PickerService = { id: string; name: string; price: number | null; imageVersion: number };

export const euro = (n: number) => `${n % 1 === 0 ? n : n.toFixed(2)} €`;

/** Referentna slika usluge; bez slike se prikazuje neutralna pločica sa makazama. */
export function Thumb({ s, size = 56 }: { s: PickerService; size?: number }) {
  if (s.imageVersion > 0) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="thumb"
        src={`/api/services/${s.id}/image?v=${s.imageVersion}`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span className="thumb thumb-empty" aria-hidden style={{ width: size, height: size, fontSize: size * 0.45 }}>
      ✂
    </span>
  );
}

/** Padajući izbor usluge: svaka opcija ima sliku, naziv i cijenu. */
export default function ServicePicker(props: {
  services: PickerService[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { services, value, onChange } = props;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = services.find((s) => s.id === value) ?? null;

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
      <button
        type="button"
        className="picker-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {selected ? (
          <>
            <Thumb s={selected} size={44} />
            <span className="picker-name">
              {selected.name}
              {selected.price !== null && <small>{euro(selected.price)}</small>}
            </span>
          </>
        ) : (
          <span className="picker-name picker-ph">Izaberi uslugu</span>
        )}
        <span className="picker-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <ul className="picker-list" role="listbox" aria-label="Usluga">
          {services.map((s) => (
            <li key={s.id} role="option" aria-selected={s.id === value}>
              <button
                type="button"
                className="picker-opt"
                aria-pressed={s.id === value}
                onClick={() => {
                  onChange(s.id);
                  setOpen(false);
                }}
              >
                <Thumb s={s} />
                <span className="picker-name">
                  {s.name}
                  {s.price !== null && <small>{euro(s.price)}</small>}
                </span>
                {s.id === value && <span aria-hidden>✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && selected.imageVersion > 0 && !open && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="picker-preview"
          src={`/api/services/${selected.id}/image?v=${selected.imageVersion}`}
          alt={`Referentna slika: ${selected.name}`}
        />
      )}
    </div>
  );
}
