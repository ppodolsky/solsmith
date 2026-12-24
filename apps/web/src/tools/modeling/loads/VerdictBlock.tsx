import { ArrowRight, ChevronDown, CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SAFETY, type Ask, type Check, type CheckKind, type Need, type PartVerdict, type Verdict } from '@buildkit/framing';
import { DOCS, SCREWS, SDPWS, type NoteCode } from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useUnits } from '../model/derived';
import { find } from '@/project/store';
import { Mend } from './Mend';
import { useHeldTo, useJudged, useLoadUnits, useRegulated, useSite } from './site';

export const VERDICT_LOOK = {
  go: { Icon: CircleCheck, text: 'text-ok', box: 'border-ok/50 bg-ok/10', bar: 'bg-ok' },
  no: { Icon: CircleX, text: 'text-err', box: 'border-err/50 bg-err/10', bar: 'bg-err' },
  unclear: { Icon: CircleHelp, text: 'text-warn', box: 'border-warn/50 bg-warn/10', bar: 'bg-warn' },
} as const;

/** Go or no-go for the timber of a roof or a floor, one line for each kind of part, and what somebody else has to confirm. */
export function VerdictBlock({
  v,
  ids,
  notes,
  show,
}: {
  v: Verdict;
  /** Of what the surface is made of. */
  ids: readonly string[];
  notes: readonly NoteCode[];
  show: (ids: readonly string[]) => void;
}) {
  const { t } = useTranslation('loads');
  const u = useUnits();
  const { Icon, text, box } = VERDICT_LOOK[v.state];
  const safety = useHeldTo(v);
  const open = v.asks.length + notes.length;
  return (
    <>
      <div role="status" className={cn('flex gap-3 rounded-lg border px-4 py-3', box)}>
        <Icon className={cn('mt-0.5 size-6 shrink-0', text)} />
        <div>
          <p className="text-base font-semibold">{t(titleOf(v))}</p>
          <p className="text-sm">
            {v.state === 'go' && safety > SAFETY.least
              ? t('verdict.hint.safety', { value: fmt(safety, 2) })
              : t(`verdict.hint.${complete(v) ? 'all' : v.state}`)}
          </p>
        </div>
      </div>
      <Mend v={v} ids={ids} />
      {v.doubts.map((d) => (
        <p key={d.code} className="text-sm">
          {t(`verdict.doubt.${d.code}`, { board: u.thick(SDPWS.sheathed.value.least) })}{' '}
          {d.ids.length > 0 && (
            <button type="button" className={LINK} onClick={() => show(d.ids)}>
              {t('verdict.show')}
            </button>
          )}
        </p>
      ))}
      {v.wants.map((w) => (
        <p key={w} className="text-sm">
          <label htmlFor={`l-${w}`} className={cn(LINK, 'cursor-pointer')}>
            {t(`verdict.wants.${w}`)}
          </label>
        </p>
      ))}
      {v.parts.length > 0 && (
        <ul>
          {v.parts.map((p) => (
            <Part key={p.id} p={p} show={show} />
          ))}
        </ul>
      )}
      {v.needs.length > 0 && (
        <Fold title={t('verdict.needs')}>
          <ul className="list-disc space-y-1 pl-4">
            {v.needs.map((n) => (
              <NeedLine key={n.kind} n={n} />
            ))}
          </ul>
        </Fold>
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

/** Everything under it has been checked, down to the ground. */
const complete = (v: Verdict) => v.state === 'go' && !v.wants.length && !v.asks.length;
/** A yes says when it is about the frame alone. */
const titleOf = (v: Verdict) => (complete(v) ? 'verdict.all' : (`verdict.${v.state}` as const));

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
  const v = (['no', 'unclear', 'go'] as const).flatMap((s) => judged.flatMap((j) => (j.v?.state === s ? [j.v] : [])))[0];
  if (!v && !surfaces.some((r) => r.subject === 'roof' || r.subject === 'canopy')) return null;
  const state = v?.state;
  const { Icon, text, box } = VERDICT_LOOK[state ?? 'unclear'];
  return (
    <Link
      to="/modeling/loads"
      className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium', state ? box : 'hover:bg-accent')}
    >
      <Icon className={cn('size-4 shrink-0', state ? text : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1">{t(v ? titleOf(v) : 'verdict.start')}</span>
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
  const whole = p.kind === 'box' || p.kind === 'wall'; // one thing, with nothing to measure
  return (
    <li className="text-sm">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 py-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="font-medium">{t(`verdict.part.${isSolid(p) ? 'solid' : p.kind}`)}</span>{' '}
            {!whole && <span className="text-muted-foreground">{name(p.material)}</span>}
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
          {!whole && (
            <p>
              {t('verdict.count', { value: String(p.count) })},{' '}
              {t(`verdict.${p.kind === 'post' || p.kind === 'stud' ? 'tall' : p.kind === 'pile' ? 'deep' : 'span'}`, {
                value: u.len(p.span),
              })}
              .{' '}
              <button type="button" className={cn(LINK, 'text-foreground')} onClick={() => show([p.id, ...(p.apart ? [p.apart.id] : [])])}>
                {t('verdict.showWorst')}
              </button>
            </p>
          )}
          <ul className="divide-y">
            {p.checks.map((c) => (
              <CheckLine key={c.kind} c={c} />
            ))}
          </ul>
        </div>
      </details>
      {bad && (
        <p className="pb-3">
          {t(`verdict.fails.${worst.kind}`)} {(!whole || p.closer) && <span className="font-medium">{t('verdict.fix')}</span>}{' '}
          {(whole
            ? p.closer
              ? [t(`verdict.whole.${p.closer <= SDPWS.joined.value ? 'twin' : 'nails'}`, { value: u.about(p.closer) })]
              : [t(`verdict.whole.${p.kind === 'box' ? 'box' : 'wall'}`)]
            : p.kind === 'pile'
              ? [
                  p.apart && t('verdict.pile.apart', { value: u.atLeast(p.apart.least) }),
                  p.longer && t('verdict.pile.longer', { value: u.atLeast(p.longer) }),
                  p.more && t('verdict.pile.more', { value: String(p.more) }),
                  p.better && t('verdict.pile.better', { name: name(p.better), value: u.atLeast(p.betterLength ?? 0) }),
                  !p.apart && !p.longer && !p.better && !p.more && t('verdict.pile.none'),
                ]
              : [
                  p.better ? t('verdict.better', { name: name(p.better) }) : t('verdict.noBetter'),
                  p.closer &&
                    t(`verdict.closer.${p.kind === 'rafter' || p.kind === 'joist' ? p.kind : p.kind === 'board' ? 'joist' : 'beam'}`, {
                      value: u.atMost(p.closer),
                    }),
                ]
          )
            .filter(Boolean)
            .join(p.kind === 'pile' ? '; ' : ', ')}
          .
        </p>
      )}
    </li>
  );
}

const STRESS: readonly CheckKind[] = ['bending', 'shear', 'compression', 'crushing'];
const PER_LENGTH: readonly CheckKind[] = ['wall', 'rack'];

/** The formula is in the units of its standard, and names them. */
function CheckLine({ c }: { c: Check }) {
  const { t } = useTranslation('loads');
  const { t: tu } = useTranslation('units');
  const l = useLoadUnits();
  const u = useUnits();
  const by = STRESS.includes(c.kind) ? l.stress : PER_LENGTH.includes(c.kind) ? l.line : l.force;
  const part = (v: number) => `1/${v > 9999 ? '9999+' : fmt(v, 0)}`;
  return (
    <li className="grid gap-x-3 py-1.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
      <span>
        {t(`verdict.check.${c.kind}`)}, {percent(c.use)} %
      </span>
      <span className="min-w-0 text-muted-foreground">
        {c.kind === 'sag'
          ? t('verdict.sagLine', { value: part(c.value), allowed: part(c.allowed) })
          : c.kind === 'depth' || c.kind === 'frost' || c.kind === 'apart'
            ? t('verdict.depthLine', { value: u.len(c.value), allowed: u.len(c.allowed) })
            : c.kind === 'reach'
              ? t('verdict.reachLine', { value: u.len(c.value), allowed: u.len(c.allowed) })
              : c.unit
                ? t(
                    `verdict.shakeLine.${c.unit}`,
                    c.unit === 'span'
                      ? { value: u.len(c.value), allowed: u.len(c.allowed) }
                      : { value: fmt(c.value, 1), allowed: fmt(c.allowed, 1) },
                  )
                : t('verdict.stressLine', { value: by(c.value), allowed: by(c.allowed) })}
        <br />
        {c.how && (
          <>
            <span className="font-mono">
              {c.kind === 'sag' ? t('verdict.under') : ''} {l.formula(c.how)}
              {c.unit || /[a-z]$/.test(c.how) || STRESS.includes(c.kind) || PER_LENGTH.includes(c.kind)
                ? ''
                : ` ${tu(c.kind === 'sag' ? 'kPa' : 'kN')}`}
            </span>
            <br />
          </>
        )}
        {c.damp && c.damp.air !== 'inside' && (
          <>
            {t(`verdict.damp.${c.damp.air}`, { is: fmt(c.damp.is, 2), dry: fmt(c.damp.dry, 2) })}
            <br />
          </>
        )}
        {DOCS[c.ref.doc].number}, {l.clause(c.ref.clause)}
      </span>
    </li>
  );
}

function AskLine({ a }: { a: Ask }) {
  const { t } = useTranslation('loads');
  const l = useLoadUnits();
  const values = { count: a.count, total: String(a.count), down: l.force(a.down), up: l.force(Math.max(0, a.up)) };
  return (
    <li>
      {t(`verdict.ask.${a.kind}`, values)}
      {a.up > 0.005 && ` ${t('verdict.andUp', values)}`}
    </li>
  );
}

const ON_SOIL: readonly Need['kind'][] = ['footing', 'strip'];

/** What a joint or a footing has to be; the model does not show them. */
function NeedLine({ n }: { n: Need }) {
  const { t } = useTranslation('loads');
  const l = useLoadUnits();
  const u = useUnits();
  const cargo = useSite()?.cargo;
  const by = n.kind === 'sheet' ? l.pressure : l.force;
  const screw = n.kind === 'battens' ? SCREWS.batten : SCREWS.frame;
  const values = {
    pieces: String(n.pieces ?? 0),
    down: by(n.down),
    up: by(Math.max(0, n.up)),
    size: (ON_SOIL.includes(n.kind) || n.kind === 'corner' ? u.atLeast : u.atMost)(n.size ?? 0),
    d: u.thick(screw.d),
    bolt: u.units === 'mm' ? 'M12' : u.thick(12),
    dowel: u.thick(25),
    along: l.line(n.down),
    thread: u.about(screw.deep),
  };
  return (
    <li>
      <span className="font-medium">{t(`verdict.need.${n.kind}.name`)}</span> {t(`verdict.need.${n.kind}.text`, values)}
      {ON_SOIL.includes(n.kind) && n.up > 0.005 && ` ${t('verdict.andUp', values)}`}
      {n.kind === 'corner' && cargo == null ? `, ${t('verdict.full')}` : ''}
      {n.deep ? `, ${t('verdict.deeper', { value: u.atLeast(n.deep) })}` : ''}
      {n.kind === 'sheet' && n.size ? `, ${t('verdict.every', { value: u.atMost(n.size) })}` : ''}
    </li>
  );
}

/** Walls of blocks or timbers bear the roof themselves, not only the wind. */
const isSolid = (p: PartVerdict): boolean => p.kind === 'wall' && p.checks.some((c) => c.kind === 'compression' || c.kind === 'crushing');
