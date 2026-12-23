import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAKERS, things, type FramingModel } from '@buildkit/framing';
import { isPile } from '@buildkit/pile-field';
import { ScriptError, type Command, type Json } from '@buildkit/script';
import { FoldCard } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useGroupName, useTitle, wholeOf } from '@/tools/modeling/design/selection';
import '@/tools/modeling/strings';
import { historyScript, manualText, runOnProject } from './assistant';
import type { VerbName, Whole } from './language';
import { history, useProject } from './store';

/** Verbs whose first value says which things. */
const ABOUT_THINGS: readonly string[] = ['move', 'copy', 'spread', 'turn', 'set', 'split', 'flip', 'ungroup', 'remove', 'remake'];
/** More steps than this are not listed; all of them can be undone. */
const LISTED = 50;

/** Everything done to the project, a tap from going back to it; and scripts, which do the same. */
export function HistoryCard() {
  const { t } = useTranslation('project');
  const log = useProject((s) => s.log);
  const go = useProject((s) => s.go);
  const from = Math.max(0, log.steps.length - LISTED);
  return (
    <FoldCard title={t('history.title')} note={log.at ? t('history.steps', { count: log.at }) : undefined} lazy>
      <ol className="max-h-60 overflow-y-auto" aria-label={t('history.title')}>
        {log.steps
          .slice(from)
          .map(({ commands }, i) => ({ commands, place: from + i + 1 }))
          .reverse()
          .map(({ commands, place }) => (
            <Place key={place} here={place === log.at} undone={place > log.at} onClick={() => go(place)}>
              <StepName commands={commands} before={history.at(log, place - 1)} />
            </Place>
          ))}
        <Place here={log.at === 0} undone={false} onClick={() => go(0)}>
          {t('history.start')}
        </Place>
      </ol>
      <Script />
    </FoldCard>
  );
}

function Place({ here, undone, onClick, children }: { here: boolean; undone: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        aria-current={here ? 'step' : undefined}
        onClick={onClick}
        className={cn(
          'w-full truncate rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted',
          here && 'bg-muted font-medium',
          undone && 'text-muted-foreground opacity-60',
        )}
      >
        {children}
      </button>
    </li>
  );
}

/** "Moved · Roof" */
function StepName({ commands, before }: { commands: readonly Command[]; before: Whole }) {
  const { t } = useTranslation('project');
  const [first] = commands;
  const picked = pickedBy(first!, before.model);
  const title = useTitle(picked);
  const groupName = useGroupName();
  const group = picked.length > 1 ? wholeOf(picked, before.model) : undefined;
  const whole = group && groupName(group);
  const parts = picked.length > 1 ? t('history.parts', { count: picked.length }) : title;
  const about = nameIn(first!) ?? pileIn(first!, before) ?? whole ?? parts;
  return (
    <>
      {t(`history.did.${first!.do as VerbName}`)}
      {about && ` · ${about}`}
      {commands.length > 1 && t('history.more', { count: commands.length - 1 })}
    </>
  );
}

function pickedBy({ do: verb, args }: Command, model: FramingModel) {
  if (!ABOUT_THINGS.includes(verb)) return [];
  try {
    return things(model, args[0]);
  } catch {
    return [];
  }
}
/** The label of the pile that a command of the drawing is about. */
const pileIn = ({ args: [id] }: Command, { design }: Whole): string | null =>
  design.doc.elements.find((e) => isPile(e) && (e.id === id || e.label === id))?.label ?? null;
/** The name something new was given. */
function nameIn({ do: verb, args: [given] }: Command): string | null {
  if (verb === 'rename') return typeof given === 'string' ? given : null;
  if (!MAKERS.some((m) => m === verb) || given === null || typeof given !== 'object') return null;
  const { name } = given as { readonly name?: Json };
  return typeof name === 'string' ? name : null;
}

function Script() {
  const { t } = useTranslation('project');
  const [source, setSource] = useState('');
  const [said, setSaid] = useState<{ text: string; wrong: boolean } | null>(null);
  const run = async () => {
    try {
      const { answer } = await runOnProject(source);
      setSaid({ text: answer === null ? t('history.done') : JSON.stringify(answer, null, 1).slice(0, 5000), wrong: false });
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      setSaid({ text: e.line === undefined ? e.message : t('history.line', { line: String(e.line), error: e.message }), wrong: true });
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid({ text: t('history.copied'), wrong: false });
    } catch {
      setSaid({ text, wrong: false }); // to be copied by hand
    }
  };
  return (
    <div className="space-y-2 border-t pt-3">
      <label className="grid gap-1.5 text-sm font-medium">
        {t('history.script')}
        <textarea
          value={source}
          onChange={(e) => setSource(e.target.value)}
          rows={4}
          spellCheck={false}
          autoCapitalize="off"
          placeholder={'spread("beam", { times: 2 })'}
          className="w-full rounded-md border bg-transparent px-3 py-2 font-mono text-base font-normal shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-xs"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void run()} disabled={!source.trim()}>
          {t('history.run')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy(historyScript())}>
          {t('history.copySteps')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy(manualText())}>
          {t('history.copyManual')}
        </Button>
      </div>
      <pre
        role="status"
        className={cn(
          'max-h-40 overflow-auto text-xs whitespace-pre-wrap empty:hidden',
          said?.wrong ? 'text-err' : 'text-muted-foreground',
        )}
      >
        {said?.text}
      </pre>
      <p className="text-xs text-muted-foreground">{t('history.hint')}</p>
    </div>
  );
}
