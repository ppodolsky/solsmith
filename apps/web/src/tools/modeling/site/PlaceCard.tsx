import { ExternalLink, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FOOT } from '@buildkit/geometry/units';
import { earthworkOf } from '@buildkit/framing';
import { BANK } from '@buildkit/norms';
import type { Land } from '@buildkit/terrain';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { doing } from '@/project/store';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { Section } from '../ui';

/** A level place dug and filled under the building, with the soil it takes. */
export function PlaceCard({ land }: { land: Land }) {
  const { t } = useTranslation('site');
  const u = useUnits();
  const [margin, setMargin] = useState(u.units === 'mm' ? 1000 : 3 * FOOT);
  const { pad } = land;
  const work = useMemo(() => earthworkOf({ land }), [land]);
  if (!pad || !work)
    return (
      <Section title={t('place.title')}>
        <p className="text-sm text-muted-foreground">{t('place.none')}</p>
        <Button variant="outline" className="w-full" onClick={() => doing.now('levelPlace', { margin })}>
          {t('place.make')}
        </Button>
      </Section>
    );
  const over = work.cut - work.fill;
  return (
    <Section
      title={t('place.title')}
      action={
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('place.remove')}
          title={t('place.remove')}
          onClick={() => doing.now('levelPlace', null)}
        >
          <Trash2 />
        </Button>
      }
    >
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <Volume label={t('place.cut')} value={u.bulk(work.cut)} />
        <Volume label={t('place.fill')} value={u.bulk(work.fill)} />
      </dl>
      <p className="text-sm">
        {Math.abs(over) < 0.05 * Math.max(work.cut, work.fill, 1)
          ? t('place.even')
          : t(over > 0 ? 'place.away' : 'place.bring', { volume: u.bulk(Math.abs(over)) })}
      </p>
      <FieldRow cols={2}>
        <Field label={t('place.level')} htmlFor="place-level">
          <LengthInput
            id="place-level"
            value={pad.level}
            min={-20_000}
            max={20_000}
            onValue={(v) => v != null && doing.typed('levelPlace', { level: v })}
          />
        </Field>
        <Field label={t('place.margin')} htmlFor="place-margin">
          <LengthInput
            id="place-margin"
            value={margin}
            min={0}
            max={50_000}
            onValue={(v) => {
              if (v == null) return;
              setMargin(v);
              doing.typed('levelPlace', { margin: v });
            }}
          />
        </Field>
      </FieldRow>
      <Button variant="outline" size="sm" onClick={() => doing.now('levelPlace', { level: 'balanced' })}>
        {t('place.balance')}
      </Button>
      <Fold title={t('place.bank')} note={`1 : ${fmt(pad.bank, 1)}`}>
        <Field label={t('place.bankOut')} htmlFor="place-bank">
          <NumberInput
            id="place-bank"
            value={pad.bank}
            min={0}
            max={20}
            digits={1}
            onValue={(v) => v != null && doing.typed('levelPlace', { bank: v })}
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          {t('place.bankHint')}{' '}
          <a className="inline-flex items-center gap-0.5 underline" href={BANK.url} target="_blank" rel="noreferrer">
            IBC {BANK.clause} <ExternalLink className="size-3" />
          </a>
        </p>
      </Fold>
      <p className="text-xs text-muted-foreground">{t('place.area', { area: u.area(work.area) })}</p>
    </Section>
  );
}

const Volume = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg bg-muted p-3">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="font-mono text-base font-semibold">{value}</dd>
  </div>
);
