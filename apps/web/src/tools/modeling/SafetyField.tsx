import { useTranslation } from 'react-i18next';
import { SAFETY } from '@buildkit/framing';
import { Field } from '@/components/field';
import { NumberInput } from '@/components/number-input';

/** How much stronger than the code asks something has to be: for the whole project, or one thing in it. */
export function SafetyField({
  id,
  value,
  least = SAFETY.least,
  onValue,
}: {
  id: string;
  value: number;
  /** What the project asks of everything in it. */
  least?: number;
  onValue: (safety: number) => void;
}) {
  const { t } = useTranslation('framing');
  return (
    <Field label={t('safety.label')} htmlFor={id}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <NumberInput
          id={id}
          className="w-24"
          value={value}
          min={least}
          max={SAFETY.most}
          digits={2}
          onValue={(v) => v != null && onValue(v)}
        />
        <p className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">{t('safety.hint')}</p>
      </div>
    </Field>
  );
}
