import { Crosshair, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { placeOf } from '@buildkit/framing';
import { landSize, levelRange, LandError, LONGEST, shifted, type Land } from '@buildkit/terrain';
import type { ReadSurvey } from '@buildkit/terrain/read';
import { Fold } from '@/components/fold';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { doing, findIn, useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { QuantityInput } from '../QuantityInput';
import { Section } from '../ui';
import { exampleLand, useFollowed, ZEROS, zeroOf } from './land';
import { SurveyDialog } from './SurveyDialog';

export interface OpenedSurvey extends ReadSurvey {
  readonly name: string;
}

// what files with surveys have, for the file dialog; the readers come once one is opened
export const ACCEPT = '.csv,.txt,.xyz,.pts,.asc,.xml,.landxml,.dxf,.3mf,.stl,.obj';
const TOO_BIG = 80e6; // bytes: a browser tab gives up not far above

const putLand = (land: Land) => doing.now('land', { ...land, zero: 'highest' });

/** The surface of the land out of a survey, and how the building stands on it. */
export function LandCard({ placing, setPlacing }: { placing: boolean; setPlacing: (v: boolean) => void }) {
  const { t } = useTranslation('site');
  const u = useUnits();
  const land = useProject((s) => s.model.land);
  const file = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState<OpenedSurvey | null>(null);
  const [pasted, setPasted] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);

  const open = async (name: string, data: Uint8Array) => {
    setWrong(null);
    try {
      const { readSurvey } = await import('@buildkit/terrain/read');
      setOpened({ name: name.replace(/\.[^.]+$/, ''), ...(await readSurvey(name, data)) });
    } catch (e) {
      const { code } = e as { code?: string };
      setWrong(t(`wrong.${(['format', 'empty', 'flat'] as const).find((c) => c === code) ?? 'damaged'}`));
    }
  };
  const openFile = async (f: File) => (f.size > TOO_BIG ? setWrong(t('wrong.big')) : open(f.name, new Uint8Array(await f.arrayBuffer())));

  return (
    <Section
      title={t('land.title')}
      action={
        land && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={t('land.remove')}
            title={t('land.remove')}
            onClick={() => doing.now('land', null)}
          >
            <Trash2 />
          </Button>
        )
      }
    >
      {land ? (
        <Lie land={land} placing={placing} setPlacing={setPlacing} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('land.none')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={land ? 'outline' : 'default'} size={land ? 'sm' : 'default'} onClick={() => file.current?.click()}>
          <Upload /> {t(land ? 'land.another' : 'land.open')}
        </Button>
        {!land && (
          <Button variant="outline" onClick={() => putLand(exampleLand(t('land.exampleName')))}>
            {t('land.example')}
          </Button>
        )}
      </div>
      {wrong && (
        <p role="alert" className="text-sm text-err">
          {wrong}
        </p>
      )}
      {!land && (
        <>
          <Fold title={t('land.paste')}>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={5}
              aria-label={t('land.paste')}
              spellCheck={false}
              placeholder={'0 0 100.00\n20 0 100.85\n20 15 101.30\n0 15 100.40'}
              className="w-full rounded-md border bg-transparent px-3 py-2 font-mono text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-xs"
            />
            <Button
              size="sm"
              disabled={!pasted.trim()}
              onClick={() => void open(`${t('land.title')}.txt`, new TextEncoder().encode(pasted))}
            >
              {t('land.use')}
            </Button>
          </Fold>
          <Fold title={t('land.files')}>
            <p className="text-muted-foreground">{t('land.filesHint')}</p>
          </Fold>
        </>
      )}
      <input
        ref={file}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openFile(f);
        }}
      />
      {opened && (
        <SurveyDialog
          opened={opened}
          onClose={() => setOpened(null)}
          onLand={(made) => {
            putLand(made);
            setOpened(null);
          }}
          onWrong={(e) => {
            setOpened(null);
            setWrong(t(`wrong.${e instanceof LandError ? e.code : 'damaged'}`, { most: u.far(LONGEST / 1e6) }));
          }}
        />
      )}
    </Section>
  );
}

/** Which point, turn and level of the land the project is at. */
function Lie({ land, placing, setPlacing }: { land: Land; placing: boolean; setPlacing: (v: boolean) => void }) {
  const { t } = useTranslation('site');
  const u = useUnits();
  const model = useProject((s) => s.model);
  const follows = useFollowed(model);
  const size = landSize(land);
  const [x, y] = u.pair('level', size.x / 1000, size.y / 1000);
  const { min, max } = levelRange(land);
  const turnTo = (turn: number) => {
    const p = placeOf(model, findIn(model));
    const centre = { x: (p.min.x + p.max.x) / 2, y: (p.min.y + p.max.y) / 2 };
    doing.typed('land', { at: shifted(land, centre, centre, turn).at, turn, zero: zeroOf(model) });
  };
  return (
    <>
      <p className="text-sm">
        {land.name && <span className="font-medium">{land.name}: </span>}
        {t('land.size', { x, y, fall: u.level((max - min) / 1000) })}
      </p>
      <Toggle variant="outline" className="w-full" pressed={placing} onPressedChange={setPlacing}>
        <Crosshair /> {t('land.place')}
      </Toggle>
      <Field label={t('land.zero')} htmlFor="land-zero">
        <NativeSelect
          id="land-zero"
          className="[&>select]:font-sans"
          value={follows ?? ''}
          onChange={(e) => e.target.value && doing.now('land', { zero: e.target.value })}
        >
          {!follows && <option value="">{t('land.typed')}</option>}
          {ZEROS.map((z) => (
            <option key={z} value={z}>
              {t(`land.zeros.${z}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <FieldRow cols={2}>
        <Field label={t('land.zeroAt', { unit: u.field('survey').unit })} htmlFor="land-zero-at">
          <QuantityInput
            id="land-zero-at"
            quantity="survey"
            value={land.zero / 1000}
            min={-1000}
            max={9000}
            onValue={(v) => v != null && doing.typed('land', { zero: v * 1000 })}
          />
        </Field>
        <Field label={t('land.turn')} htmlFor="land-turn">
          <NumberInput id="land-turn" value={land.turn} digits={1} min={-360} max={360} onValue={(v) => v != null && turnTo(v)} />
        </Field>
      </FieldRow>
    </>
  );
}
