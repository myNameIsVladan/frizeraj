"use client";

import Dropdown from "./Dropdown";

export type PickerService = { id: string; name: string; price: number | null; imageVersion: number; imageUrl: string | null };

export const euro = (n: number) => `${n % 1 === 0 ? n : n.toFixed(2)} €`;

/** Adresa slike: otpremljena (admin) ima prednost nad početnom. */
export const imageSrc = (s: Pick<PickerService, "id" | "imageVersion" | "imageUrl">) =>
  s.imageVersion > 0 ? `/api/services/${s.id}/image?v=${s.imageVersion}` : s.imageUrl;

/** Referentna slika usluge; bez slike se prikazuje neutralna pločica sa makazama. */
export function Thumb({ s, size = 56 }: { s: PickerService; size?: number }) {
  const src = imageSrc(s);
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="thumb" src={src} alt="" width={size} height={size} loading="lazy" style={{ width: size, height: size }} />
    );
  }
  return (
    <span className="thumb thumb-empty" aria-hidden style={{ width: size, height: size, fontSize: size * 0.45 }}>
      ✂
    </span>
  );
}

/** Padajući izbor usluge: svaka opcija ima sliku, naziv i cijenu; izabrana se vidi i krupnije ispod. */
export default function ServicePicker(props: {
  services: PickerService[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { services, value, onChange } = props;
  const selected = services.find((s) => s.id === value) ?? null;
  const src = selected ? imageSrc(selected) : null;

  return (
    <Dropdown
      label="Usluga"
      placeholder="Izaberi uslugu"
      value={value}
      onChange={onChange}
      items={services.map((s) => ({
        id: s.id,
        label: s.name,
        sub: s.price !== null ? euro(s.price) : undefined,
        thumb: (size) => <Thumb s={s} size={size} />,
      }))}
      below={
        selected &&
        src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="picker-preview" src={src} alt={`Referentna slika: ${selected.name}`} />
        )
      }
    />
  );
}
