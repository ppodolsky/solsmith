import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Answers, Preset, Question, Recipe } from '@buildkit/framing';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useRecipeByHand } from '@/tools/modeling/design/byhand';
import { ByHandLine } from '@/tools/modeling/design/ByHandLine';
import { Choice, FormDialog, Len, Mat, Num } from '@/tools/modeling/design/form';
import { useProject } from '../store';
import type { View } from './built-in';
import { make } from './open';
import type { Trial } from './run';
import { useCounted, useFault, useScriptTrial } from './trial';

interface Props {
  readonly preset: Pick<Preset, 'name' | 'about'>;
  readonly source: string;
  readonly view: View;
  /** What it made before, to be made again with other answers. */
  readonly again?: Recipe;
  readonly onClose: () => void;
}
/** A generator's questions as a form; what it makes is said before it is made. */
export function PresetForm({ preset, source, view, again, onClose }: Props) {
  const { t } = useTranslation('project');
  const [answers, setAnswers] = useState<Answers>((again?.answers ?? {}) as Answers);
  const { trial, isWorking } = useScriptTrial(source, answers, view, again);
  const byHand = useRecipeByHand(again);
  const counted = useCounted();
  const fault = useFault();
  const isDrawn = useProject((s) => s.design.doc.points.length + s.design.backgrounds.length > 0);
  const [refused, setRefused] = useState<Trial | null>(null);
  const run = async (instead: boolean) => {
    const done = await make(source, answers, view, { instead, name: preset.name, again, isDropped: !byHand.isKept });
    if (done.error) setRefused(done);
    else onClose();
  };
  const isReady = !!trial && !trial.error && trial.commands.length > 0;
  return (
    <FormDialog
      title={preset.name}
      description={preset.about ?? preset.name}
      error={fault(refused, true) ?? fault(trial, false)}
      submit={t(again ? 'presets.change' : 'presets.add')}
      isReady={!!trial}
      onSubmit={() => isReady && void run(false)}
      onClose={onClose}
      other={
        view === '2d' &&
        isDrawn && (
          <Button type="button" variant="outline" disabled={!isReady} onClick={() => void run(true)}>
            {t('presets.instead')}
          </Button>
        )
      }
    >
      {preset.about && <p className="text-sm text-muted-foreground">{preset.about}</p>}
      <Questions
        list={trial?.questions ?? []}
        answers={answers}
        onAnswers={(a) => {
          setRefused(null);
          setAnswers(a);
        }}
        view={view}
      />
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {isWorking ? t('presets.working') : isReady && counted(trial.made)}
      </p>
      <ByHandLine kept={byHand} isApart={false} />
    </FormDialog>
  );
}

/** The fields for what a script asks. */
export function Questions(p: { list: readonly Question[]; answers: Answers; onAnswers: (a: Answers) => void; view: View }) {
  return (
    <div className="grid gap-3 empty:hidden sm:grid-cols-2">
      {p.list.map((q, i) => (
        <Ask
          key={q.label}
          id={`q-${i}`}
          // what was just chosen is shown before the script has run with it
          question={Object.hasOwn(p.answers, q.label) ? { ...q, value: p.answers[q.label]! } : q}
          view={p.view}
          onAnswer={(v) => p.onAnswers({ ...p.answers, [q.label]: v })}
        />
      ))}
    </div>
  );
}

const FAR = 1_000_000; // mm, where a script sets no limit

function Ask({ id, question: q, view, onAnswer }: { id: string; question: Question; view: View; onAnswer: (v: Answers[string]) => void }) {
  const { t } = useTranslation(['framing', 'project']);
  const common = { id, label: q.label };
  switch (q.kind) {
    case 'length': {
      const { min = -FAR, max = FAR } = q;
      // a drawing from above is in millimetres for everybody
      return <Len {...common} value={Number(q.value)} min={min} max={max} onValue={onAnswer} {...(view === '2d' && { units: 'mm' })} />;
    }
    case 'number': {
      const { min = -FAR, max = FAR } = q;
      return <Num {...common} value={Number(q.value)} min={min} max={max} digits={q.whole ? 0 : 3} onValue={onAnswer} />;
    }
    case 'yesNo':
      return (
        <label className="row-span-2 flex items-center gap-2 self-end py-2 text-sm font-medium">
          <Switch checked={q.value === true} onCheckedChange={onAnswer} /> {q.label}
        </label>
      );
    case 'choice': {
      // numbers stay numbers
      const options = q.of.map((o, i) => ({ value: String(i), label: o.label }));
      const chosen = q.of.findIndex((o) => o.value === q.value);
      return <Choice {...common} value={String(chosen)} options={options} onValue={(i) => onAnswer(q.of[Number(i)]!.value)} />;
    }
    case 'material':
      return (
        <Mat
          {...common}
          kinds={[q.of === 'pile' ? 'stick' : q.of]}
          piles={q.of === 'pile'}
          value={typeof q.value === 'string' ? q.value : null}
          onValue={(v) => v && onAnswer(v)}
        />
      );
    case 'thing':
      return (
        <Field label={q.label} htmlFor={id}>
          <NativeSelect
            id={id}
            className="[&>select]:font-sans"
            value={typeof q.value === 'string' ? q.value : ''}
            disabled={!q.of.length}
            onChange={(e) => onAnswer(e.target.value)}
          >
            {!q.of.length && <option value="">{t('project:presets.nothingThere')}</option>}
            {q.of.map((c) => (
              <option key={c.id} value={c.id}>
                {c.role === 'container'
                  ? t('role.box', { name: c.name })
                  : [c.role && t(`role.${c.role}` as 'role.stick'), c.name].filter(Boolean).join(' ')}
              </option>
            ))}
          </NativeSelect>
        </Field>
      );
  }
}
