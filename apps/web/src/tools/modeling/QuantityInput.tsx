import { NumberInput, type NumberInputProps } from '@/components/number-input';
import { typedText } from '@/lib/format';
import { useUnits } from './model/derived';
import type { Quantity } from './model/units';

export interface QuantityInputProps extends Omit<NumberInputProps, 'digits'> {
  readonly quantity: Quantity;
  /** What is taken when nothing is typed, shown in the empty field. */
  readonly usual?: number;
}

/**
 * A quantity typed in the units of the project; `value`, `usual`, `min`, `max` and what `onValue` gets
 * are in SI. Its unit goes into the label: `useUnits().field(quantity).unit`.
 */
export function QuantityInput({ quantity, value, usual, min, max, onValue, ...props }: QuantityInputProps) {
  const { shown, si, digits } = useUnits().field(quantity);
  return (
    <NumberInput
      {...props}
      digits={digits}
      value={value == null ? null : shown(value)}
      {...(min != null && { min: shown(min) })}
      {...(max != null && { max: shown(max) })}
      {...(usual != null && { placeholder: typedText(shown(usual), digits) })}
      onValue={(v) => onValue(v == null ? null : si(v))}
    />
  );
}
