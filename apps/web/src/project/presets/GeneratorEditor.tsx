import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Answers, Preset } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import i18n from '@/i18n';
import { translateQuoted } from '@/i18n/presets';
import { FormDialog } from '@/tools/modeling/design/form';
import { historyScript, manualText } from '../assistant';
import { ScriptBox } from '../ScriptBox';
import { EXAMPLE, type View } from './built-in';
import { builtIns, savePreset } from './collection';
import { Questions } from './PresetForm';
import { useCounted, useFault, useScriptTrial } from './trial';

const EXAMPLE_ID = 'example';
const HISTORY_ID = 'history';
/** What a new generator can begin with. */
const startOf = (id: string): string => {
  if (id === HISTORY_ID) return historyScript();
  const makes = builtIns().find((p) => p.id === id)?.makes;
  return makes?.kind === 'script' ? makes.source : translateQuoted(EXAMPLE, i18n.language);
};

/** Writing a generator: its name, its script, and at once what it would ask and make. */
export function GeneratorEditor({ preset, view, onClose }: { preset?: Preset; view: View; onClose: () => void }) {
  const { t } = useTranslation('project');
  const [name, setName] = useState(preset?.name ?? '');
  const [begin, setBegin] = useState(EXAMPLE_ID);
  const [source, setSource] = useState(() => (preset?.makes.kind === 'script' ? preset.makes.source : startOf(EXAMPLE_ID)));
  const [answers, setAnswers] = useState<Answers>({});
  const [copied, setCopied] = useState(false);
  const { trial } = useScriptTrial(source, answers, view);
  const counted = useCounted();
  const fault = useFault()(trial, true);
  const made = trial && !trial.error ? counted(trial.made) : '';
  const save = () => {
    if (!name.trim() || !source.trim()) return;
    // one with a mistake can be kept too, to go on with later
    savePreset({ ...(preset?.about && { about: preset.about }), name: name.trim(), makes: { kind: 'script', source } }, preset?.id);
    onClose();
  };
  const copyManual = async () => {
    await navigator.clipboard.writeText(manualText());
    setCopied(true);
  };
  return (
    <FormDialog
      title={t(preset ? 'presets.editTitle' : 'presets.writeTitle')}
      description={t('presets.writeHint')}
      error={null}
      submit={t('presets.save')}
      isReady={!!name.trim() && !!source.trim()}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('presets.name')} htmlFor="g-name">
          <Input id="g-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </Field>
        {!preset && (
          <Field label={t('presets.beginWith')} htmlFor="g-begin">
            <NativeSelect
              id="g-begin"
              className="[&>select]:font-sans"
              value={begin}
              onChange={(e) => {
                setBegin(e.target.value);
                setSource(startOf(e.target.value));
                setAnswers({});
              }}
            >
              <option value={EXAMPLE_ID}>{t('presets.example')}</option>
              <option value={HISTORY_ID}>{t('presets.fromHistory')}</option>
              {builtIns()
                .filter((p) => p.makes.kind === 'script')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </NativeSelect>
          </Field>
        )}
      </div>
      <ScriptBox label={t('history.script')} value={source} onValue={setSource} rows={12} />
      <p role={fault ? 'alert' : 'status'} className={fault ? 'text-sm text-err' : 'min-h-5 text-sm text-muted-foreground'}>
        {fault ?? (made ? t('presets.makes', { what: made }) : trial && t('presets.makesNothing'))}
      </p>
      {!!trial?.questions.length && (
        <Fold title={t('presets.itsForm')} note={trial.questions.map((q) => q.label).join(', ')}>
          <Questions list={trial.questions} answers={answers} onAnswers={setAnswers} view={view} />
        </Fold>
      )}
      <Fold title={t('presets.help')}>
        <p className="text-sm text-muted-foreground">{t('presets.writeHint')}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void copyManual()}>
          {t(copied ? 'history.copied' : 'history.copyManual')}
        </Button>
      </Fold>
    </FormDialog>
  );
}
