import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { LengthUnits, Material, MaterialKind } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LengthInput } from '../LengthInput';
import { usePreset } from '../model/derived';
import { MaterialSelect } from '../ui';

/** Shell of the generator dialogs: a scrolling form with its error and buttons always in view. */
export function FormDialog({
  title,
  description,
  error,
  submit,
  onSubmit,
  onClose,
  other,
  isReady = true,
  children,
}: {
  title: string;
  description: string;
  error: string | null;
  submit: string;
  onSubmit: () => void;
  onClose: () => void;
  /** Another way to go on, next to the main one. */
  other?: ReactNode;
  /** Everything it needs is filled in. */
  isReady?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 p-4 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="max-sm:px-6">{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">{children}</div>
          {error && (
            <p role="alert" className="text-sm font-medium text-err">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            {other}
            <Button type="submit" disabled={!!error || !isReady}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Fields that belong together; with a `note` of what is chosen they are folded away. */
export function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  if (note != null)
    return (
      <div role="group" aria-label={title} className="border-t pt-2">
        <Fold title={title} note={note}>
          <div className="grid gap-3 sm:grid-cols-2">{children}</div>
        </Fold>
      </div>
    );
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function Num({
  id,
  label,
  value,
  onValue,
  min = 0,
  max = 50_000,
  digits = 1,
  aside,
}: {
  id: string;
  label: string;
  value: number;
  onValue: (v: number) => void;
  min?: number;
  max?: number;
  digits?: number;
  /** See `Field`. */
  aside?: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} aside={aside}>
      <NumberInput id={id} value={value} min={min} max={max} digits={digits} onValue={(v) => v != null && onValue(v)} />
    </Field>
  );
}

/** A length, named with its unit where the value itself does not say it. */
export function Len({
  label,
  value,
  onValue,
  min = 0,
  max = 50_000,
  id,
  units: shown,
  aside,
}: Omit<Parameters<typeof Num>[0], 'digits'> & { units?: LengthUnits }) {
  const { t } = useTranslation('framing');
  const preset = usePreset();
  const units = shown ?? preset.units;
  return (
    <Field label={units === 'mm' ? `${label}, ${t('mm')}` : label} htmlFor={id} aside={aside}>
      <LengthInput id={id} units={units} value={value} min={min} max={max} digits={1} onValue={(v) => v != null && onValue(v)} />
    </Field>
  );
}

export function Mat({
  id,
  label,
  kinds,
  value,
  onValue,
  none,
  piles,
  only,
  aside,
}: {
  id: string;
  label: string;
  kinds: readonly MaterialKind[];
  value: string | null;
  onValue: (v: string | null) => void;
  none?: string;
  piles?: boolean;
  only?: (m: Material) => boolean;
  aside?: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} aside={aside}>
      <MaterialSelect id={id} kinds={kinds} value={value} onValue={onValue} none={none} piles={piles} {...(only && { only })} />
    </Field>
  );
}

export function Choice<T extends string>({
  id,
  label,
  value,
  options,
  onValue,
  aside,
}: {
  id: string;
  label: string;
  value: T;
  options: readonly { readonly value: T; readonly label: string }[];
  onValue: (v: T) => void;
  aside?: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} aside={aside}>
      <NativeSelect id={id} className="[&>select]:font-sans" value={value} onChange={(e) => onValue(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}
