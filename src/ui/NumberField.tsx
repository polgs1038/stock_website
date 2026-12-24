import { useLayoutEffect, useReducer, useRef, useState } from 'react';

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  whole?: boolean;
  onChange: (v: number) => void;
}

/** Adds thousands commas and keeps whatever is typed after the decimal point. */
function withCommas(text: string): string {
  const [whole = '', ...rest] = text.replace(/[^\d.]/g, '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return rest.length ? `${grouped}.${rest.join('')}` : grouped;
}

/** Keeps what's being typed, and passes on only numbers in range. */
export function NumberField({ id, label, value, min, max, whole, onChange }: NumberFieldProps) {
  const [text, setText] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Characters to the right of the cursor, ignoring commas, so it stays put when commas move. */
  const after = useRef<number | null>(null);
  // Deleting a comma leaves the text as it was, so ask for a redraw to put the cursor back.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const read = (t: string) => (t === '' ? NaN : +t.replace(/,/g, ''));
  const ok = (v: number) => v >= min && v <= max && (!whole || Number.isInteger(v));
  const bad = text != null && !ok(read(text));

  useLayoutEffect(() => {
    const el = input.current;
    if (!el || after.current == null) return;
    let position = el.value.length;
    for (let left = after.current; left > 0 && position > 0; position--) if (el.value[position - 1] !== ',') left--;
    if (el.value[position - 1] === ',') position--;
    el.setSelectionRange(position, position);
    after.current = null;
  });

  return (
    <label htmlFor={id}>{label}
      <input id={id} ref={input} type="text" inputMode={whole ? 'numeric' : 'decimal'} autoComplete="off" value={text ?? withCommas(`${value}`)}
        aria-invalid={bad} aria-describedby={bad ? `${id}-error` : undefined}
        onChange={(e) => {
          const typed = e.target.value;
          after.current = typed.slice(e.target.selectionStart ?? typed.length).replace(/[^\d.]/g, '').length;
          const next = withCommas(typed);
          setText(next);
          redraw();
          const v = read(next);
          if (ok(v)) onChange(v);
        }}
        onBlur={() => setText(null)} />
      {bad && <small id={`${id}-error`} className="bad">{whole ? 'A whole number' : 'A number'} from {min} to {max.toLocaleString('en-AU')}</small>}
    </label>
  );
}
