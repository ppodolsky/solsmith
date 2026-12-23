import { ArrowRight, ChevronDown, CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Ask, Check, PartVerdict, Verdict } from '@buildkit/framing';
import { DOCS, type NoteCode } from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useUnits } from '../model/derived';
import { find } from '../model/store';
import { useJudged, useLoadUnits, useRegulated } from './site';

export const VERDICT_LOOK = {
  go: { Icon: CircleCheck, text: 'text-ok', box: 'border-ok/50 bg-ok/10', bar: 'bg-ok' },
  no: { Icon: CircleX, text: 'text-err', box: 'border-err/50 bg-err/10', bar: 'bg-err' },
  unclear: { Icon: CircleHelp, text: 'text-warn', box: 'border-warn/50 bg-warn/10', bar: 'bg-warn' },
} as const;

/** Go or no-go for the timber of a roof, one line for each kind of part, and what somebody else has to confirm. */
export function VerdictBlock({ v, notes, show }: { v: Verdict; notes: readonly NoteCode[]; show: (ids: readonly string[]) => void }) {
  const { t } = useTranslation('loads');
  const { Icon, text, box } = VERDICT_LOOK[v.state];
  const open = v.asks.length + notes.length;
  return (
    <>
      <div role="status" className={cn('flex gap-3 rounded-lg border px-4 py-3', box)}>
        <Icon className={cn('mt-0.5 size-6 shrink-0', text)} />
        <div>
          <p className="text-base font-semibold">{t(`verdict.${v.state}`)}</p>
          <p className="text-sm">{t(`verdict.hint.${v.state}`)}</p>
        </div>
      </div>
      {v.doubts.map((d) => (
        <p key={d.code} className="text-sm">
          {t(`verdict.doubt.${d.code}`)}{' '}
          {d.ids.length > 0 && (
            <button type="button" className={LINK} onClick={() => show(d.ids)}>
              {t('verdict.show')}
            </button>
          )}
        </p>
      ))}
      {v.parts.length > 0 && (
        <ul>
          {v.parts.map((p) => (
            <Part key={`${p.kind} ${p.material}`} p={p} show={show} />
          ))}
        </ul>
      )}
      {open > 0 && (
        <Fold title={t('verdict.asks', { value: String(open) })}>
          <ul className="list-disc space-y-1 pl-4">
            {v.asks.map((a) => (
              <AskLine key={a.kind} a={a} />
            ))}
            <NoteItems notes={notes} />
          </ul>
        </Fold>
      )}
    </>
  );
}

const LINK = 'font-medium underline underline-offset-2';

export function Notes({ notes }: { notes: readonly NoteCode[] }) {
  return (
    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
      <NoteItems notes={notes} />
    </ul>
  );
}

function NoteItems({ notes }: { notes: readonly NoteCode[] }) {
  const { t } = useTranslation('loads');
  return notes.map((x) => <li key={x}>{t(`note.${x}`)}</li>);
}

/** One line for the Design tab: the worst verdict in the model, or what it takes to get one. */
export function VerdictLink() {
  const { t } = useTranslation('loads');
  const surfaces = useRegulated();
  const judged = useJudged();
  if (!surfaces.some((r) => r.subject === 'roof' || r.subject === 'canopy')) return null;
  const states = judged.flatMap((j) => j.v?.state ?? []);
  const state = (['no', 'unclear', 'go'] as const).find((s) => states.includes(s));
  const { Icon, text, box } = VERDICT_LOOK[state ?? 'unclear'];
  return (
    <Link
      to="/modeling/loads"
      className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium', state ? box : 'hover:bg-accent')}
    >
      <Icon className={cn('size-4 shrink-0', state ? text : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1">{t(state ? `verdict.${state}` : 'verdict.start')}</span>
      <ArrowRight className="size-4 shrink-0" />
    </Link>
  );
}

const percent = (use: number) => fmt(use * 100, 0);

function Part({ p, show }: { p: PartVerdict; show: (ids: readonly string[]) => void }) {
  const { t } = useTranslation('loads');
  const u = useUnits();
  const name = (id: string) => {
    const m = find(id);
    return m ? u.name(m) : id;
  };
  const worst = p.checks.reduce((a, c) => (c.use > a.use ? c : a));
  const bad = p.use > 1;
  return (
    <li className="text-sm">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="font-medium">{t(`verdict.part.${p.kind}`)}</span>{' '}
            <span className="text-muted-foreground">{name(p.material)}</span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-muted max-sm:order-last max-sm:w-full sm:w-2/5" aria-hidden>
            <span
              className={cn('block h-full rounded-full', VERDICT_LOOK[bad ? 'no' : p.use > 0.9 ? 'unclear' : 'go'].bar)}
              style={{ width: `${Math.min(100, p.use * 100)}%` }}
            />
          </span>
          <span className={cn('w-14 text-right font-mono font-semibold', bad && 'text-err')}>{percent(p.use)} %</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-1 pb-3 text-xs text-muted-foreground">
          <p>
            {t('verdict.count', { value: String(p.count) })},{' '}
            {t(p.kind === 'post' ? 'verdict.tall' : 'verdict.span', { value: u.len(p.span) })}.{' '}
            <button type="button" className={cn(LINK, 'text-foreground')} onClick={() => show([p.id])}>
              {t('verdict.showWorst')}
            </button>
          </p>
          <ul className="divide-y">
            {p.checks.map((c) => (
              <CheckLine key={c.kind} c={c} />
            ))}
          </ul>
        </div>
      </details>
      {bad && (
        <p className="pb-3">
          {t(`verdict.fails.${worst.kind}`)} <span className="font-medium">{t('verdict.fix')}</span>{' '}
          {[
            p.better ? t('verdict.better', { name: name(p.better) }) : t('verdict.noBetter'),
            p.closer && t(`verdict.closer.${p.kind === 'rafter' ? 'rafter' : 'beam'}`, { value: u.len(Math.floor(p.closer / 10) * 10) }),
          ]
            .filter(Boolean)
            .join(', ')}
          .
        </p>
      )}
    </li>
  );
}

function CheckLine({ c }: { c: Check }) {
  const { t } = useTranslation('loads');
  const l = useLoadUnits();
  const part = (v: number) => `1/${v > 9999 ? '9999+' : fmt(v, 0)}`;
  return (
    <li className="grid gap-x-3 py-1.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
      <span>
        {t(`verdict.check.${c.kind}`)}, {percent(c.use)} %
      </span>
      <span className="min-w-0 text-muted-foreground">
        {c.kind === 'sag'
          ? t('verdict.sagLine', { value: part(c.value), allowed: part(c.allowed) })
          : t('verdict.stressLine', { value: l.stress(c.value), allowed: l.stress(c.allowed) })}
        <br />
        <span className="font-mono">
          {c.kind === 'sag' ? t('verdict.under') : ''} {l.formula(c.how)}
          {c.kind === 'sag' ? ` ${t('unit.kPa')}` : ''}
        </span>
        <br />
        {DOCS[c.ref.doc].number}, {l.clause(c.ref.clause)}
      </span>
    </li>
  );
}

function AskLine({ a }: { a: Ask }) {
  const { t } = useTranslation('loads');
  const l = useLoadUnits();
  const by = a.kind === 'skin' ? l.pressure : l.force;
  const lifts = a.up > 0.005;
  const values = { count: a.count, total: String(a.count), down: by(a.down), up: by(Math.max(0, a.up)) };
  return (
    <li>
      {t(`verdict.ask.${a.kind}`, values)}
      {lifts && a.kind !== 'joint' && a.kind !== 'tie' && a.kind !== 'sway' && a.kind !== 'skin' && ` ${t('verdict.andUp', values)}`}
    </li>
  );
}
