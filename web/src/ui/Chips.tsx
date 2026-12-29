import type { ReactNode } from 'react';

interface Option<V extends string> {
  value: V;
  label: ReactNode;
  /** Nama untuk pembaca layar, bila tulisannya hanya disingkat. */
  name?: string;
  disabled?: boolean;
}

interface One<V extends string> {
  label: string;
  options: Option<V>[];
  value: V | null;
  onChange: (value: V) => void;
  /** Belum dipilih padahal wajib. */
  wrong?: boolean;
}

/** Pilihan tunggal berbentuk pil yang turun baris sendiri. */
export function Chips<V extends string>({ label, options, value, onChange, wrong }: One<V>) {
  return (
    <div className={wrong ? 'chips wrong' : 'chips'} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="chip" aria-pressed={o.value === value} aria-label={o.name} disabled={o.disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface Many<V extends string> extends Omit<One<V>, 'value' | 'onChange'> {
  value: readonly V[];
  onToggle: (value: V, on: boolean) => void;
}

/** Boleh lebih dari satu. */
export function CheckChips<V extends string>({ label, options, value, onToggle, wrong }: Many<V>) {
  return (
    <div className={wrong ? 'chips wrong' : 'chips'} role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" role="checkbox" className="chip" aria-checked={on} aria-label={o.name} disabled={o.disabled} onClick={() => onToggle(o.value, !on)}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
