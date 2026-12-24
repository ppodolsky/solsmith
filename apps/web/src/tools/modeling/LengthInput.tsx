import { useEffect, useState } from 'react';
import { feetInchesTyped, parseFeetInches, type LengthUnits } from '@buildkit/framing';
import { NumberInput, type NumberInputProps } from '@/components/number-input';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { usePreset } from './model/derived';

/** A length in the units of the project's preset; the value is always millimetres. */
export function LengthInput({ units, ...props }: NumberInputProps & { units?: LengthUnits }) {
  const preset = usePreset();
  return (units ?? preset.units) === 'mm' ? <NumberInput {...props} /> : <FeetInput {...props} />;
}

/** Keeps what is typed and passes on only lengths it can read, as {@link NumberInput} does. */
function FeetInput({ value, onValue, min, max, allowEmpty, digits: _, className, onFocus, onBlur, ...rest }: NumberInputProps) {
  const show = (v: number | null) => (v == null ? '' : feetInchesTyped(v));
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(show(value));
  }, [value, focused]);
  const fits = (v: number | null): v is number => v != null && (min == null || v >= min - 0.1) && (max == null || v <= max + 0.1);
  const invalid = text.trim() === '' ? !allowEmpty : !fits(parseFeetInches(text));
  return (
    <Input
      autoComplete="off"
      autoCorrect="off"
      value={text}
      aria-invalid={invalid || undefined}
      className={cn('font-mono', className)}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFeetInches(e.target.value);
        if (e.target.value.trim() === '' && allowEmpty) onValue(null);
        else if (fits(v)) onValue(v);
      }}
      {...rest}
    />
  );
}
