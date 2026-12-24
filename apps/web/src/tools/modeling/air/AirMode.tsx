import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { airedBases, type AirDay } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Workbench } from '@/components/workbench';
import { useAssistant } from '@/project/assistant';
import { useHistoryKeys } from '@/project/historyKeys';
import { useProject } from '@/project/store';
import { StageView } from '@/stage/StageView';
import { PlaceCard } from '../heat/PlaceCard';
import { useHeat } from '../heat/report';
import { Library } from '../loads/Library';
import { baseName } from '../design/selection';
import { useEditor } from '../model/editor';
import { AnswerCard, NoHouse } from './AnswerCard';
import { pictureOf } from './arrows';
import { BackCard } from './BackCard';
import { ClosedCard } from './ClosedCard';
import { DayLine, DayPicker } from './DayLine';
import { DuctsCard } from './DuctsCard';
import { FlowLabels } from './FlowLabels';
import { PassagesFold } from './PassagesFold';
import { PeopleCard } from './PeopleCard';
import { useAir } from './report';

const selectedIds = () => useEditor.getState().selection;
const NOTHING: readonly string[] = [];

/** Whether a house has enough fresh air, where the air goes in it, and what is laid for that. */
export default function AirMode() {
  const { t } = useTranslation('air');
  const { t: named } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const [chosen, setChosen] = useState<string>();
  const [asked, setAsked] = useState<AirDay>('calm');
  const [shown, setShown] = useState(NOTHING);
  const bases = airedBases(model);
  const on = bases.some((b) => b.key === chosen) ? chosen : undefined;
  const r = useAir(on);
  const heat = useHeat(r && !r.isBox ? r.key : undefined);
  useHistoryKeys();
  useAssistant(selectedIds);
  const flows = r && (r.days.find((d) => d.day === asked) ?? r.days[0]!);
  const picture = useMemo(() => (flows ? pictureOf(model, flows, shown) : null), [model, flows, shown]);
  if (!r || !flows || !picture) return <NoHouse />;
  const warm = r.isBox || typeof heat === 'string' ? null : heat;
  return (
    <div className="touch-targets h-full">
      <Workbench
        className="max-lg:[&>:last-child]:h-[46vh] max-lg:[&>:last-child]:min-h-[300px] max-lg:[&>:last-child]:flex-none"
        tools={
          <>
            {bases.length > 1 && (
              <Field label={t('of')} htmlFor="a-of">
                <NativeSelect id="a-of" className="[&>select]:font-sans" value={r.key} onChange={(e) => setChosen(e.target.value)}>
                  {bases.map((b) => (
                    <option key={b.key} value={b.key}>
                      {baseName(named, b)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <AnswerCard r={r} show={(ids) => setShown(shown === ids ? NOTHING : ids)} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {r.days.length > 1 && <DayPicker r={r} day={flows.day} onDay={setAsked} />}
              <DayLine r={r} f={flows} />
            </div>
          </>
        }
        stage={
          <StageView
            label={t('view')}
            shapes={picture.shapes}
            grid={null}
            fitKey={r.key}
            over={(stage) => <FlowLabels stage={stage} spots={picture.spots} />}
          />
        }
        panel={
          <>
            {!r.weather && (
              <>
                <p className="px-4 text-sm">{t('now.noPlace')}</p>
                <PlaceCard r={null} />
              </>
            )}
            {!r.isBox && <PeopleCard r={r} heat={warm} />}
            <DuctsCard r={r} />
            <ClosedCard r={r} />
            {warm && <BackCard r={warm} />}
            <PassagesFold f={flows} />
            <div className="space-y-1 px-4">
              <p role="note" className="pb-2 text-sm">
                {t('engineer')}
              </p>
              <Fold title={t('about.title')}>
                <p className="text-muted-foreground">{t('about.text')}</p>
              </Fold>
              <Library code={r.code} />
            </div>
          </>
        }
      />
    </div>
  );
}
