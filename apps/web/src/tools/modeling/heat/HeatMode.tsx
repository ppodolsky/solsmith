import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { energyOf, housesOf } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { useAssistant } from '@/project/assistant';
import { useHistoryKeys } from '@/project/historyKeys';
import { useProject } from '@/project/store';
import { HouseDialog } from '../design/HouseDialog';
import { AirLink } from '../air/AirLink';
import { Library } from '../loads/Library';
import { useSite } from '../loads/site';
import { useEditor } from '../model/editor';
import { AnswerCard } from './AnswerCard';
import { GroundCard } from './GroundCard';
import { ImproveCard } from './ImproveCard';
import { LossesCard } from './LossesCard';
import { PlaceCard } from './PlaceCard';
import { PlanCard } from './PlanCard';
import { useHeat } from './report';
import { SourceCard } from './SourceCard';
import { SunCard } from './SunCard';
import { YearCard } from './YearCard';

const selectedIds = () => useEditor.getState().selection;

/** How a house keeps warm and dry: what goes out through its layers, its air, its sun, and heat from the ground. */
export default function HeatMode() {
  const { t } = useTranslation('heat');
  const model = useProject((s) => s.model);
  const site = useSite();
  const [house, setHouse] = useState<string>();
  const [adding, setAdding] = useState(false);
  const houses = housesOf(model);
  const r = useHeat(houses.some((h) => h.id === house) ? house : undefined);
  useHistoryKeys();
  useAssistant(selectedIds);

  return (
    // on a phone the place comes first: nothing can be said before it is known
    <div className="touch-targets mx-auto grid max-w-[1400px] gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
      <div className="space-y-4 lg:col-start-2 lg:row-start-1">
        {houses.length > 1 && (
          <Field label={t('house')} htmlFor="w-house">
            <NativeSelect
              id="w-house"
              className="[&>select]:font-sans"
              value={house ?? houses[0]!.id}
              onChange={(e) => setHouse(e.target.value)}
            >
              {houses.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <PlaceCard r={typeof r === 'string' ? null : r} />
      </div>
      <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {r === 'noHouse' ? (
          <div className="space-y-3 p-6 text-center">
            <p className="text-sm text-muted-foreground">{t('none.house')}</p>
            <Button onClick={() => setAdding(true)}>{t('none.add')}</Button>
          </div>
        ) : r === 'noPlace' ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{t('none.place')}</p>
        ) : (
          <>
            <AnswerCard r={r} energy={energyOf(model, r)} />
            {r.verdict !== 'open' && <ImproveCard r={r} energy={energyOf(model, r)} />}
            <LossesCard r={r} />
            <AirLink house={r.house} />
            <GroundCard r={r} />
            <SunCard r={r} />
            <YearCard r={r} />
          </>
        )}
      </div>
      <div className="space-y-4 lg:col-start-2 lg:row-start-2">
        {typeof r !== 'string' && <SourceCard energy={energyOf(model, r)} />}
        {typeof r !== 'string' && <PlanCard r={r} />}
        <div className="space-y-1 px-4">
          <p role="note" className="pb-2 text-sm">
            {t('engineer')}
          </p>
          <Fold title={t('about.title')}>
            <p className="text-muted-foreground">{t('about.text')}</p>
          </Fold>
          <Library code={site?.code ?? null} />
        </div>
      </div>
      {adding && <HouseDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
