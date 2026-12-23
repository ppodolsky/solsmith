import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { boxMesh, cylinderMesh, fitsBed, joinBounds, sizeOfBounds, type Mesh, type Triple } from '@buildkit/mesh';
import { Field, FieldRow } from '@/components/field';
import { FoldCard } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Section } from '../ui';
import { checkOf } from './checks';
import { usePrint } from './store';

/** The printer's bed, whether everything fits it, and new boxes and cylinders to put on it. */
export function BedCard({ onAdd }: { onAdd: (name: string, mesh: Mesh) => void }) {
  const { t } = useTranslation('print');
  const { bed, setBed, bodies } = usePrint();
  const [kind, setKind] = useState<'box' | 'cylinder'>('box');
  const [size, setSize] = useState<Triple>([20, 20, 20]);
  const [diameter, setDiameter] = useState(5);
  const all = joinBounds(bodies.map((b) => checkOf(b).bounds));
  const total = all && sizeOfBounds(all);
  const fit = total && fitsBed(total, bed);
  const with1 = (v: Triple, k: 0 | 1 | 2, x: number) => v.map((o, i) => (i === k ? x : o)) as unknown as Triple;

  return (
    <>
      <Section title={t('shape.title')}>
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as 'box')} aria-label={t('shape.kind')}>
          <option value="box">{t('shape.box')}</option>
          <option value="cylinder">{t('shape.cylinder')}</option>
        </NativeSelect>
        <FieldRow cols={kind === 'box' ? 3 : 2}>
          {kind === 'box' ? (
            <>
              <Field label="X" htmlFor="new-x">
                <NumberInput id="new-x" value={size[0]} min={0.1} max={5000} onValue={(v) => v && setSize(with1(size, 0, v))} />
              </Field>
              <Field label="Y" htmlFor="new-y">
                <NumberInput id="new-y" value={size[1]} min={0.1} max={5000} onValue={(v) => v && setSize(with1(size, 1, v))} />
              </Field>
            </>
          ) : (
            <Field label={t('shape.diameter')} htmlFor="new-d">
              <NumberInput id="new-d" value={diameter} min={0.1} max={5000} onValue={(v) => v && setDiameter(v)} />
            </Field>
          )}
          <Field label={kind === 'box' ? 'Z' : t('shape.height')} htmlFor="new-z">
            <NumberInput id="new-z" value={size[2]} min={0.1} max={5000} onValue={(v) => v && setSize(with1(size, 2, v))} />
          </Field>
        </FieldRow>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => onAdd(t(`shape.${kind}`), kind === 'box' ? boxMesh(...size) : cylinderMesh(diameter, size[2]))}
        >
          {t('shape.add')}
        </Button>
      </Section>
      <FoldCard
        title={t('bed.title')}
        note={fit === 'tooBig' ? <span className="font-medium text-err">{t('fit.tooBig')}</span> : `${bed.join(' × ')} ${t('mm')}`}
      >
        <FieldRow cols={3}>
          {(['X', 'Y', 'Z'] as const).map((axis, k) => (
            <Field key={axis} label={`${axis}, ${t('mm')}`} htmlFor={`bed-${axis}`}>
              <NumberInput
                id={`bed-${axis}`}
                value={bed[k as 0]}
                min={10}
                max={5000}
                digits={1}
                onValue={(v) => v && setBed(with1(bed, k as 0, v))}
              />
            </Field>
          ))}
        </FieldRow>
        {total && (
          <p className="text-xs text-muted-foreground">
            {t('bed.all')} <span className="font-mono">{total.map((v) => fmt(v, 1)).join(' × ')}</span> —{' '}
            <span className={cn('font-medium', fit === 'tooBig' ? 'text-err' : 'text-ok')}>{t(`fit.${fit!}`)}</span>
          </p>
        )}
      </FoldCard>
    </>
  );
}
