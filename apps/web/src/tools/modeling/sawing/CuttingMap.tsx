import { FileSpreadsheet, Printer } from 'lucide-react';
import { Fragment, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { piecesCsv, TRIM, workOf, type PieceKind, type SawnStick, type SawPlan } from '@buildkit/framing';
import { Fold, FoldCard } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { download, fileBase } from '@/lib/file';
import { decimalSeparator, fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useProject } from '@/project/store';
import { useMaterialLanguage, useTakeoff, useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { useSawn } from './done';
import { PieceSheet } from './PieceDrawing';
import { isLabelled, useSawPlans } from './plans';
import { PrintedMap } from './PrintedMap';
import { StickBar } from './StickBar';
import { useSawWords } from './words';

/** What to saw out of every stick that is bought, and the drawing of each piece on a tap. */
export function CuttingMap() {
  const { t } = useTranslation('sawing');
  const plans = useSawPlans();
  const sawn = useSawn(plans);
  const name = useProject((s) => s.name);
  const lang = useMaterialLanguage();
  const u = useUnits();
  const words = useSawWords();
  const [isPrinting, setPrinting] = useState(false);
  const onPrinted = useCallback(() => setPrinting(false), []);
  if (!plans.length) return null;
  const csv = () => {
    const col = ['mark', 'material', 'count', 'length', 'near', 'far', 'start', 'end', 'cutouts'] as const;
    const text = piecesCsv(plans, {
      headers: col.map((c) => t(`col.${c}`)),
      lang,
      decimal: decimalSeparator(),
      in: u.units,
      cutout: words.cutout,
    });
    download(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${fileBase(name, 'pieces')}.csv`);
  };
  return (
    <FoldCard title={t('title')} note={sawn.done > 0 && t('done', { done: String(sawn.done), all: String(sawn.all) })} lazy>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setPrinting(true)}>
          <Printer /> {t('print')}
        </Button>
        <Button variant="outline" size="sm" onClick={csv}>
          <FileSpreadsheet /> CSV
        </Button>
      </div>
      <Fold title={t('how.title')}>
        <HowToSaw />
      </Fold>
      <div className="space-y-6">
        {plans.map((p) => (
          <Material key={p.material.id} plan={p} sawn={sawn} />
        ))}
      </div>
      {isPrinting && <PrintedMap plans={plans} onDone={onPrinted} />}
    </FoldCard>
  );
}

/** The few rules by which the map is right. */
export function HowToSaw() {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const { kerf, trim } = useProject((s) => s.model.settings);
  const size = { trim: u.len(trim ?? TRIM), kerf: u.thick(kerf) };
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>{t('how.trim', { size: size.trim })}</li>
      <li>
        {t('how.mark')} {t('how.slant')}
      </li>
      <li>{t('how.blade', { kerf: size.kerf })}</li>
      <li>{t('how.order')}</li>
      <li>{t('how.write')}</li>
    </ol>
  );
}

/** One section: its pieces, and its sticks. One drawing is open at a time, right under what was tapped. */
function Material({ plan, sawn }: { plan: SawPlan; sawn: ReturnType<typeof useSawn> }) {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const words = useSawWords();
  const take = useTakeoff();
  const [open, setOpen] = useState<{ readonly place: string; readonly kind: PieceKind } | null>(null);
  const { material, kinds, sticks } = plan;
  const feet = take.sticks.find((s) => s.material.id === material.id)?.boardFeet ?? 0;
  const toggle = (place: string) => (kind: PieceKind) =>
    setOpen((now) => (now?.place === place && now.kind.key === kind.key ? null : { place, kind }));
  // a piece can go when the project changes
  const shown = open && kinds.find((k) => k.key === open.kind.key);
  const long = kinds.filter((k) => !sticks.some((s) => s.pieces.some((p) => p.kind === k)));
  const longest = Math.max(...sticks.map((s) => s.stock));
  return (
    <section className="space-y-3" aria-label={u.name(material)}>
      <h3 className="flex flex-wrap items-baseline gap-x-3 text-sm font-medium">
        {u.name(material)}
        <span className="text-xs font-normal text-muted-foreground">
          {t('waste', { value: fmt(plan.waste * 100, 0) })}
          {u.units === 'ftin' && feet > 0 && ` · ${t('boardFeet', { value: fmt(feet, 0) })}`}
        </span>
      </h3>
      <ul className="flex flex-wrap gap-1.5" aria-label={t('pieces')}>
        {kinds.map((k) => {
          const isOpen = open?.place === 'list' && shown === k;
          const size = u.mark(k.blank.length);
          return (
            <li key={k.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={t('piece', { mark: k.mark, size, count: k.ids.length })}
                onClick={() => toggle('list')(k)}
                className={cn('rounded-md bg-muted px-2 py-1 font-mono text-xs hover:bg-muted/70', isOpen && 'ring-2 ring-ring')}
              >
                <strong className="font-semibold">{k.mark}</strong> {size} × {k.ids.length}
              </button>
            </li>
          );
        })}
      </ul>
      {open?.place === 'list' && shown && <Opened kind={shown} />}
      {long.length > 0 && <p className="text-xs text-err">{t('tooLong', { marks: long.map((k) => k.mark).join(', ') })}</p>}
      <ul className="space-y-4" aria-label={t('sticks')}>
        {sticks.map((s) => (
          <li key={s.key} className="space-y-1">
            <StickHead stick={s} sawn={sawn} />
            <StickBar
              stick={s}
              high={material.height}
              longest={longest}
              open={open?.place === s.key ? shown?.mark : null}
              onPiece={toggle(s.key)}
              label={t('stick', { stock: u.long(s.stock), pieces: words.marksIn(s), rest: u.bare(s.rest) })}
            />
            <StickLines stick={s} longest={longest} />
            {open?.place === s.key && shown && <Opened kind={shown} />}
          </li>
        ))}
      </ul>
      {sticks.length > 0 && <p className="text-xs text-muted-foreground">{words.work(workOf(plan)).join(' · ')}</p>}
    </section>
  );
}

function StickHead({ stick, sawn }: { stick: SawnStick; sawn: ReturnType<typeof useSawn> }) {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const { marksIn } = useSawWords();
  const count = stick.ids.length;
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-primary dark:scheme-dark"
        checked={sawn.isSawn(stick)}
        onChange={() => sawn.toggle(stick)}
        aria-label={t('sawn', { stock: u.long(stick.stock), count, pieces: marksIn(stick) })}
      />
      <span className={cn('font-mono', sawn.isSawn(stick) && 'text-muted-foreground line-through')}>
        {u.long(stick.stock)} × <strong className="font-semibold">{count}</strong>
      </span>
    </label>
  );
}

/** Where the lines are, and what is left. */
export function StickLines({ stick, longest }: { stick: SawnStick; longest: number }) {
  const { t } = useTranslation('sawing');
  const u = useUnits();
  const { line, marksIn } = useSawWords();
  const rest = stick.rest >= 1 && t('rest', { value: u.bare(stick.rest) });
  return (
    <p className="text-xs">
      {!isLabelled(stick, longest) && <span className="block font-mono font-semibold">{marksIn(stick)}</span>}
      {stick.lines.length ? (
        <>
          {t('lines')}{' '}
          <span className="font-mono">
            {stick.lines.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{line(l)}</span>
              </Fragment>
            ))}
          </span>
        </>
      ) : (
        t('whole')
      )}
      {rest && <span className="text-muted-foreground print:text-black"> · {rest}</span>}
      {!stick.isTrimmed && stick.lines.length > 0 && <span className="block text-warn print:text-black">{t('full')}</span>}
    </p>
  );
}

function Opened({ kind }: { kind: PieceKind }) {
  const { t } = useTranslation('sawing');
  return (
    <div className="space-y-2 rounded-lg border p-3" role="region" aria-label={t('drawing.title', { mark: kind.mark })}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <strong className="font-semibold">{t('drawing.title', { mark: kind.mark })}</strong>
        <Link to="/modeling/design" className="text-xs font-medium underline" onClick={() => useEditor.getState().select(kind.ids)}>
          {t('drawing.show')}
        </Link>
      </div>
      <PieceSheet kind={kind} />
    </div>
  );
}
