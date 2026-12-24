import { useState } from 'react';

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  whole?: boolean;
  onChange: (v: number) => void;
}

/** Keeps what's being typed, and passes on only numbers in range. */
export function NumberField({ id, label, value, min, max, whole, onChange }: NumberFieldProps) {
  const [text, setText] = useState<string | null>(null);
  const read = (t: string) => (t.trim() === '' ? NaN : +t);
  const ok = (v: number) => v >= min && v <= max && (!whole || Number.isInteger(v));
  const bad = text != null && !ok(read(text));
  return (
    <label htmlFor={id}>{label}
      <input id={id} type="number" min={min} max={max} step={whole ? 1 : 'any'} value={text ?? value} aria-invalid={bad} aria-describedby={bad ? `${id}-error` : undefined}
        onChange={(e) => { setText(e.target.value); const v = read(e.target.value); if (ok(v)) onChange(v); }}
        onBlur={() => setText(null)} />
      {bad && <small id={`${id}-error`} className="bad">{whole ? 'A whole number' : 'A number'} from {min} to {max.toLocaleString('en-AU')}</small>}
    </label>
  );
}
