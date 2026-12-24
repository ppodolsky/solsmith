import { ExternalLink } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { INSIDE, OUTSIDE, type GuardGroup, type Protection, type WoodProblem } from '@buildkit/framing';
import { DOCS, PRACTICE, SP2, WPA, type Ref } from '@buildkit/norms';
import { UNTREATED } from '@buildkit/physics';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { years } from '@/lib/format';
import { doing } from '@/project/store';
import { useLoadUnits } from '../loads/site';
import { VERDICT_LOOK } from '../loads/VerdictBlock';
import { finishOf } from '../model/colours';
import { useMaterialLanguage, useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { Section } from '../ui';
import { useProtection, useWoodWords } from './words';

/** What the wood is treated with: how much of it, how it looks, and what is wrong. */
export function WoodCard() {
  const { t } = useTranslation('wood');
  const p = useProtection();
  const words = useWoodWords();
  const card = useRef<HTMLDivElement>(null);
  const { state } = useLocation() as { state: { to?: string } | null };
  useEffect(() => {
    if (state?.to === 'wood') card.current?.scrollIntoView({ block: 'center' });
  }, [state]);
  if (!p.pieces.size) return null;

  const list = words.amounts(p);
  const again = p.renewals.flatMap((r) => [{ sun: r.flat ?? r.sun ?? r.shade!, shade: r.shade ?? r.sun ?? r.flat! }]);
  const yard = p.groups.filter((g) => g.base === 'pressure').reduce((s, g) => s + g.ids.length, 0);
  return (
    <div ref={card}>
      <Section
        title={t('title')}
        action={
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={p.on} onCheckedChange={(on) => doing.now('protect', on ? {} : null)} /> {t('on')}
          </label>
        }
      >
        <div className="space-y-1 text-sm">
          <p className="font-medium">{list ? t(p.on ? 'takes' : 'would', { list }) : t('nothing')}</p>
          {p.on && yard > 0 && <p>{t('yard', { count: yard })}</p>}
          {p.on && again.length > 0 && (
            <p>{t('renew', { sun: years(Math.min(...again.map((y) => y.sun))), shade: years(Math.min(...again.map((y) => y.shade))) })}</p>
          )}
        </div>
        <Problems p={p} />
        {p.on && <Looks p={p} />}
        <Fold title={t('where')}>
          <Places p={p} />
        </Fold>
        {p.on && p.groups.some((g) => g.base !== 'none') && <p className="text-xs text-muted-foreground">{t('safe')}</p>}
      </Section>
    </div>
  );
}

/** The one choice that is left to taste: how it looks outside, and inside when there are boards. */
function Looks({ p }: { p: Protection }) {
  const { t } = useTranslation('wood');
  const all = [...p.pieces.values()];
  const [out, inside] = [
    all.some((g) => g.place.wet),
    all.some((g) => g.place.areas.in > 0 && (g.role === 'lining' || g.role === 'course')),
  ];
  if (!out && !inside) return null;
  return (
    <FieldRow cols={2}>
      {out && (
        <Field label={t('outside')} htmlFor="w-out">
          <NativeSelect
            id="w-out"
            className="[&>select]:font-sans"
            value={p.plan.outside}
            onChange={(e) => doing.now('protect', { outside: e.target.value })}
          >
            {OUTSIDE.map((x) => (
              <option key={x} value={x}>
                {t(`outsides.${x}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {inside && (
        <Field label={t('inside')} htmlFor="w-in">
          <NativeSelect
            id="w-in"
            className="[&>select]:font-sans"
            value={p.plan.inside}
            onChange={(e) => doing.now('protect', { inside: e.target.value })}
          >
            {INSIDE.map((x) => (
              <option key={x} value={x}>
                {t(`insides.${x}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
    </FieldRow>
  );
}

/** What is wrong, a box for each kind, with the button that mends it. */
function Problems({ p }: { p: Protection }) {
  const { t } = useTranslation('wood');
  const words = useWoodWords();
  const u = useUnits();
  const { Icon, box, text } = VERDICT_LOOK.no;
  return (['bare', 'unsuited', 'low'] as const).map((kind) => {
    const all = p.problems.filter((x) => x.kind === kind);
    if (!all.length) return null;
    const ids = all.flatMap((x) => x.ids);
    const above = (x: WoodProblem) => Math.min(...x.ids.map((id) => p.pieces.get(id)!.place.above));
    const where = words.list([...new Set(all.map((x) => words.why(x.why, above(x))))]);
    return (
      <div key={kind} role="alert" className={`flex gap-3 rounded-lg border px-3 py-2 text-sm ${box}`}>
        <Icon className={`mt-0.5 size-4 shrink-0 ${text}`} />
        <div className="space-y-2">
          <p>
            {kind === 'low'
              ? t('problem.low', { clear: u.len(PRACTICE.clear.value) })
              : t(`problem.${kind}`, { count: ids.length, docs: words.docs(all), where })}
          </p>
          <div className="flex flex-wrap gap-2">
            {kind !== 'low' && (
              <Button size="sm" onClick={() => doing.now('protect', p.on ? { of: ids, with: null } : {})}>
                {t(p.on ? 'problem.usual' : 'problem.protect')}
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <Link to="/modeling/design" onClick={() => useEditor.getState().select(ids)}>
                {t('problem.show')}
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  });
}

/** Every group of wood: where it is, what it gets, and which clause wants that. */
function Places({ p }: { p: Protection }) {
  const { t } = useTranslation('wood');
  const { t: tf } = useTranslation('framing');
  const words = useWoodWords();
  const lang = useMaterialLanguage();
  const names = (g: GuardGroup) => g.roles.map((r) => tf(`role.${r}` as 'role.post')).join(', ');
  const { usual, asked } = WPA.lasts.value;
  const inGround = p.on && p.groups.some((g) => g.use === '4' && g.base === 'pressure');
  return (
    <>
      <ul className="divide-y">
        {p.groups.map((g) => (
          <li key={`${g.why} ${g.base} ${g.out} ${g.in} ${g.own}`} className="py-2">
            <Link
              to="/modeling/design"
              className="flex items-baseline justify-between gap-3 hover:underline"
              onClick={() => useEditor.getState().select(g.ids)}
            >
              <span className="min-w-0 font-medium">
                <span
                  aria-hidden
                  className="mr-1.5 inline-block size-2.5 rounded-full border"
                  style={{ background: `var(${finishOf(p.pieces.get(g.ids[0]!)) ?? '--mat-wood'})` }}
                />
                {names(g)}
              </span>
              <span className="shrink-0 font-mono">{g.ids.length}</span>
            </Link>
            <p className="text-muted-foreground">
              {words.why(g.why, g.above)} → {words.what(g, g.grade[lang])}
              {g.asked && (
                <>
                  {' · '}
                  <Clause of={g.asked} />
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
      {inGround && (
        <p>
          {t('ground', { bare: String(UNTREATED.value), usual: String(usual), asked: String(asked) })}{' '}
          <Clause of={{ doc: 'wpa', clause: WPA.lasts.clause }} />
        </p>
      )}
      {(p.code === 'ru' || p.plan.fire) && p.on && (
        <div className="space-y-1">
          <label className="flex items-center gap-2">
            <Switch checked={p.plan.fire ?? false} onCheckedChange={(fire) => doing.now('protect', { fire })} /> {t('fire')}
          </label>
          {p.code === 'ru' && (
            <p className="text-muted-foreground">
              {t('fireHint', { storeys: String(SP2.free.value) })} <Clause of={{ doc: 'sp2', clause: SP2.free.clause }} />
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Clause({ of }: { of: Ref }) {
  const { clause } = useLoadUnits();
  return (
    <a
      href={DOCS[of.doc].url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 whitespace-nowrap hover:underline"
    >
      {DOCS[of.doc].number}, {clause(of.clause)} <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}
