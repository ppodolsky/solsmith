import { Crosshair } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Judged } from '@buildkit/framing';
import { DOCS, type Design, type Load, type NoteCode } from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { Section } from '../ui';
import { useLoadUnits } from './site';
import { Notes, VerdictBlock } from './VerdictBlock';

/** One regulated surface: whether it holds, what acts on it, and on demand how that came about. */
export function SurfaceCard({ r, report, v, ...beside }: Judged) {
  const { t } = useTranslation('loads');
  const u = useUnits();
  const l = useLoadUnits();
  const navigate = useNavigate();
  const of = (kind: Design['kind']) => report.designs.find((d) => d.kind === kind);
  const [down, up, edge] = [of('down'), of('up'), of('edge')];
  const level = r.plan > 0; // roofs and floors: down and up; walls and fences: in and out
  /** All of it at once; walls stand on different sides of the wind, so theirs do not add up. */
  const inAll = (kPa: number) => (level ? t('design.inAll', { value: l.force(kPa * r.plan) }) : '');
  const show = (ids: readonly string[]) => {
    useEditor.getState().select(ids);
    void navigate('/modeling/design');
  };
  const { subject } = r;
  const why = v ? null : whyNoVerdict({ r, ...beside });
  // the verdict follows every force to its support; only without one is it shared out by distance
  const followed = !!v && v.doubts.length === 0;
  const step = r.spacing;
  const posts = r.supports.filter((s) => s.kind === 'post');
  const worst = posts.reduce<(typeof posts)[number] | null>((a, b) => (!a || b.area > a.area ? b : a), null);
  const box = r.supports.filter((s) => s.kind === 'box').reduce((s, x) => s + x.area, 0);
  const lifts = up && up.value < 0;

  const known = report.designs.length > 0;
  // what makes the verdict less sure goes to the list for the engineer
  const ofLoads = (x: NoteCode) => !v || x === 'strength' || x === 'noEdge' || x === 'blocked';
  const plain = report.notes.filter(ofLoads);
  const doubtful = report.notes.filter((x) => !ofLoads(x) && x !== 'valley'); // that one is a doubt of the verdict itself
  const figures = (
    <dl className="grid gap-3 sm:grid-cols-3">
      {down && <Figure name={t(level ? 'design.down' : 'design.in')} value={l.pressure(down.value)} more={inAll(down.value)} />}
      {up && (
        <Figure
          name={t(level ? 'design.up' : 'design.out')}
          value={l.pressure(-up.value)}
          more={lifts ? inAll(-up.value) : t('design.noLift')}
        />
      )}
      {edge && <Figure name={t('design.edge')} value={l.pressure(-edge.value)} more={t('design.edgeHint')} />}
    </dl>
  );

  return (
    <Section
      title={
        <>
          {t(`subject.${r.surface.use === 'loft' ? 'ceiling' : subject}`)}{' '}
          <span className="font-normal text-muted-foreground">
            {[
              u.area(r.area),
              level && r.surface.slope >= 1 ? t('slope', { value: fmt(r.surface.slope, 1) }) : '',
              subject === 'floor' ? t(`use.${r.surface.use}`) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </>
      }
      action={
        <Button variant="ghost" size="icon-sm" onClick={() => show(r.ids)} aria-label={t('show')} title={t('show')}>
          <Crosshair />
        </Button>
      }
    >
      {!known && (
        <p className="text-sm">
          <label htmlFor="l-snow" className="cursor-pointer font-medium underline underline-offset-2">
            {t('site.missing')}
          </label>
        </p>
      )}
      {v ? <VerdictBlock v={v} ids={r.ids} notes={doubtful} show={show} /> : known && figures}
      {known && why && <p className="text-xs text-muted-foreground">{t(`verdict.${why}`)}</p>}
      {known && (
        <Fold title={t(v ? 'loadsAndHow' : 'details')}>
          {v && figures}
          {step != null && down && (
            <Line title={t('bearer.title', { step: u.len(step) })}>
              {t(level ? 'bearer.down' : 'bearer.in', { value: l.line((down.value * step) / 1000) })}
              {lifts && `, ${t(level ? 'bearer.up' : 'bearer.out', { value: l.line((-up.value * step) / 1000) })}`}
            </Line>
          )}
          {subject === 'fence' && down && (
            <Line title={t('fence.title')}>
              {t('fence.force', { value: l.line(down.value * r.surface.top) })},{' '}
              {t('fence.moment', { value: l.moment((down.value * r.surface.top ** 2) / 2) })}
            </Line>
          )}
          {!followed && (!!worst || box > 0) && down && up && (
            <Line
              title={t('posts.title')}
              hint={t('posts.hint', { value: fmt(report.uneven, 2) })}
              action={
                worst && (
                  <Button variant="link" size="sm" className="h-auto p-0" onClick={() => show(worst.ids)}>
                    {t('posts.show')}
                  </Button>
                )
              }
            >
              {worst && (
                <span className="block">
                  {t('posts.one', { total: String(posts.length), area: u.area(worst.area) })}:{' '}
                  <strong className="font-semibold">
                    {t('posts.down', { value: l.force(down.value * worst.area * report.uneven) })},{' '}
                    {lifts ? t('posts.up', { value: l.force(-up.value * worst.area * report.uneven) }) : t('posts.noLift')}
                  </strong>
                </span>
              )}
              {box > 0 && (
                <span className="block">
                  {t('posts.box', { area: u.area(box) })}:{' '}
                  <strong className="font-semibold">
                    {t('posts.down', { value: l.force(down.value * box) })},{' '}
                    {lifts ? t('posts.up', { value: l.force(-up.value * box) }) : t('posts.noLift')}
                  </strong>
                </span>
              )}
            </Line>
          )}
          {plain.length > 0 && <Notes notes={plain} />}
          <ul className="divide-y">
            {report.loads.map((x) => (
              <Row key={x.kind} name={t(`kind.${x.kind === 'live' && subject !== 'floor' ? 'liveRoof' : x.kind}`)} x={x} />
            ))}
            {report.designs.map((x) => (
              <Row
                key={`= ${x.kind}`}
                strong
                name={t(`design.${x.kind === 'edge' ? 'edge' : level ? x.kind : x.kind === 'down' ? 'in' : 'out'}`)}
                x={x}
              />
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {t('design.hint')} {t('basis')}
          </p>
        </Fold>
      )}
    </Section>
  );
}

/** Why there are loads only; null for a roof, whose loads are not known then either. */
function whyNoVerdict({ r, withRoof, withFloor, onSlab }: Pick<Judged, 'r' | 'withRoof' | 'withFloor' | 'onSlab'>) {
  if (withRoof) return 'withRoof';
  if (withFloor) return 'withFloor';
  if (r.subject === 'roof' || r.subject === 'canopy') return null;
  if (r.subject !== 'floor') return 'onlyRoofs';
  return onSlab ? 'onSlab' : r.bearers.length ? 'needsSite' : 'noJoists';
}

function Figure({ name, value, more }: { name: string; value: string; more: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="font-mono text-lg font-semibold">{value}</dd>
      {more && <dd className="text-xs text-muted-foreground">{more}</dd>}
    </div>
  );
}

function Line({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-0.5 border-t pt-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {action}
      </div>
      <p>{children}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Row({ name, x, strong = false }: { name: string; x: Load | Design; strong?: boolean }) {
  const l = useLoadUnits();
  return (
    <li className="grid gap-x-3 py-1.5 sm:grid-cols-[11rem_6rem_minmax(0,1fr)]">
      <span className={strong ? 'font-semibold' : undefined}>{name}</span>
      <span className={`font-mono ${strong ? 'font-semibold' : ''}`}>{l.pressure(x.value)}</span>
      <span className="min-w-0 text-xs text-muted-foreground">
        <span className="font-mono">{l.formula(x.how)}</span>
        <br />
        {DOCS[x.ref.doc].number}, {l.clause(x.ref.clause)}
      </span>
    </li>
  );
}
