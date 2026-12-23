import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generateHouse, presetOf, WALLS, type FramingModel, type HouseSpec, type Note, type Opening } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { uid } from '@/lib/id';
import { LengthInput } from '../LengthInput';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { find, useFraming } from '../model/store';
import { freeSpot, roundFor } from './start';
import { Choice, FormDialog, Len, Mat, Part } from './form';
import { useAttempt } from './attempt';

type Spec = Omit<HouseSpec, 'origin'>;

function startSpec(preset: FramingModel['preset']): Spec {
  const { defaults: d, units } = presetOf(preset);
  const round = roundFor(units);
  const opening = (o: Opening): Opening => ({
    ...o,
    offset: round(o.offset),
    width: round(o.width),
    height: round(o.height),
    sill: round(o.sill),
  });
  return {
    length: round(6000),
    width: round(4000),
    height: round(2700),
    stud: d.stud,
    studSpacing: d.studSpacing,
    plate: d.plate,
    topPlates: 2,
    header: d.header,
    openings: [
      opening({ id: 'door', wall: 'front', kind: 'door', offset: 1000, width: 1000, height: 2100, sill: 0 }),
      opening({ id: 'window', wall: 'front', kind: 'window', offset: 3300, width: 1500, height: 1200, sill: 900 }),
    ],
    sheathing: d.sheathing,
    insulation: d.insulation,
    joist: null,
    joistSpacing: d.joistSpacing,
    subfloor: null,
  };
}

let remembered: { preset: FramingModel['preset']; spec: Spec } | null = null;

export function HouseDialog({ onClose, onNotes }: { onClose: () => void; onNotes: (n: readonly Note[]) => void }) {
  const { t } = useTranslation('framing');
  const attempt = useAttempt();
  const u = useUnits();
  const model = useFraming((s) => s.model);
  const { preset } = model;
  const [spec, setSpec] = useState<Spec>(() => (remembered?.preset === preset ? remembered.spec : startSpec(preset)));
  const set = (patch: Partial<Spec>) => setSpec((s) => ({ ...s, ...patch }));
  const setOpening = (id: string, patch: Partial<Opening>) =>
    set({ openings: spec.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const id = useMemo(() => uid('house-'), []);
  const origin = useMemo(() => freeSpot(model.items), [model.items]);
  const n = model.groups.filter((g) => g.footprint).length + 1;
  const made = attempt(() => generateHouse({ ...spec, origin }, find, id, n > 1 ? `${t('house.name')} ${n}` : t('house.name')));
  const none = t('none');
  const named = (id: string | null) => (id ? u.name(find(id)!) : none);
  const round = roundFor(presetOf(preset).units);
  const newWindow = { offset: round(1000), width: round(1000), height: round(1200), sill: round(900) };

  const create = () => {
    if (!made.value) return;
    remembered = { preset, spec };
    useFraming.getState().addGenerated(made.value);
    useEditor.getState().select([]);
    onNotes(made.value.notes);
    onClose();
  };

  return (
    <FormDialog
      title={t('house.title')}
      description={t('house.description')}
      error={made.error}
      submit={t('house.submit')}
      onSubmit={create}
      onClose={onClose}
    >
      <Part title={t('house.part.size')}>
        <Len id="h-length" label={t('house.length')} value={spec.length} min={500} onValue={(length) => set({ length })} />
        <Len id="h-width" label={t('house.width')} value={spec.width} min={500} onValue={(width) => set({ width })} />
        <Len id="h-height" label={t('house.height')} value={spec.height} min={500} max={6000} onValue={(height) => set({ height })} />
      </Part>
      <div role="group" aria-label={t('house.part.openings')} className="border-t pt-2">
        <Fold title={t('house.part.openings')} note={String(spec.openings.length)}>
          <p className="text-xs text-muted-foreground">{t('house.openingsHint')}</p>
          {spec.openings.map((o, i) => (
            <div
              key={o.id}
              className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-4"
              role="group"
              aria-label={`${t(`house.kind.${o.kind}`)} ${i + 1}`}
            >
              <NativeSelect
                value={o.kind}
                onChange={(e) => setOpening(o.id, { kind: e.target.value as Opening['kind'] })}
                aria-label={t('house.opening.kind')}
              >
                <option value="door">{t('house.kind.door')}</option>
                <option value="window">{t('house.kind.window')}</option>
              </NativeSelect>
              <NativeSelect
                value={o.wall}
                onChange={(e) => setOpening(o.id, { wall: e.target.value as Opening['wall'] })}
                aria-label={t('house.opening.wall')}
              >
                {WALLS.map((w) => (
                  <option key={w} value={w}>
                    {t(`house.wall.${w}`)}
                  </option>
                ))}
              </NativeSelect>
              {(['offset', 'width', 'height', 'sill'] as const)
                .filter((k) => k !== 'sill' || o.kind === 'window')
                .map((k) => (
                  <label key={k} className="space-y-1 text-xs text-muted-foreground">
                    {t(`house.opening.${k}`)}
                    <LengthInput
                      className="text-foreground"
                      value={o[k]}
                      min={0}
                      max={50_000}
                      digits={1}
                      onValue={(v) => v != null && setOpening(o.id, { [k]: v })}
                    />
                  </label>
                ))}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="self-end justify-self-end text-destructive sm:col-start-4"
                onClick={() => set({ openings: spec.openings.filter((x) => x.id !== o.id) })}
                aria-label={t('house.opening.remove')}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => set({ openings: [...spec.openings, { id: uid('o'), wall: 'back', kind: 'window', ...newWindow }] })}
          >
            <Plus /> {t('house.opening.add')}
          </Button>
        </Fold>
      </div>
      <Part title={t('house.part.walls')} note={named(spec.stud)}>
        <Mat
          id="h-stud"
          label={t('house.stud')}
          kinds={['stick']}
          value={spec.stud}
          onValue={(v) => v && set({ stud: v, ...(spec.plate === spec.stud ? { plate: v } : {}) })}
        />
        <Len
          id="h-stud-step"
          label={t('house.studSpacing')}
          value={spec.studSpacing}
          min={150}
          max={1500}
          onValue={(studSpacing) => set({ studSpacing })}
        />
        <Choice
          id="h-plates"
          label={t('house.topPlates')}
          value={spec.topPlates === 2 ? '2' : '1'}
          onValue={(v) => set({ topPlates: v === '2' ? 2 : 1 })}
          options={[
            { value: '1', label: t('house.plates.single') },
            { value: '2', label: t('house.plates.double') },
          ]}
        />
        <Mat id="h-plate" label={t('house.plate')} kinds={['stick']} value={spec.plate} onValue={(v) => v && set({ plate: v })} />
        <Mat id="h-header" label={t('house.header')} kinds={['stick']} value={spec.header} onValue={(v) => v && set({ header: v })} />
        <Mat
          id="h-sheathing"
          label={t('house.sheathing')}
          kinds={['sheet']}
          value={spec.sheathing}
          none={none}
          onValue={(sheathing) => set({ sheathing })}
        />
        <Mat
          id="h-insulation"
          label={t('house.insulation')}
          kinds={['slab']}
          value={spec.insulation}
          none={none}
          onValue={(insulation) => set({ insulation })}
        />
      </Part>
      <Part title={t('house.part.floor')} note={named(spec.joist)}>
        <Mat id="h-joist" label={t('house.joist')} kinds={['stick']} value={spec.joist} none={none} onValue={(joist) => set({ joist })} />
        {spec.joist && (
          <>
            <Len
              id="h-joist-step"
              label={t('house.joistSpacing')}
              value={spec.joistSpacing}
              min={150}
              max={1500}
              onValue={(joistSpacing) => set({ joistSpacing })}
            />
            <Mat
              id="h-subfloor"
              label={t('house.subfloor')}
              kinds={['sheet']}
              value={spec.subfloor}
              none={none}
              onValue={(subfloor) => set({ subfloor })}
            />
          </>
        )}
      </Part>
    </FormDialog>
  );
}
