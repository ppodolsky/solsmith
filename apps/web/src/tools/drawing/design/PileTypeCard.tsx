import { useTranslation } from 'react-i18next';
import { materialName, substanceOf, type Language, type PileMaterial } from '@buildkit/framing';
import { isPileMaterial, PRESETS } from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fmt } from '@/lib/format';
import { PILE_ABOVE, PILE_DEPTH, sheetPile } from '@/tools/bridge/sheet';
import { usualPile } from '@/tools/bridge/sync';
import { useDesign } from '../model/derived';
import { useProject } from '../model/store';

const LISTS = [
  { id: 'ru', piles: PRESETS.ru.materials.filter(isPileMaterial) },
  { id: 'us', piles: PRESETS.us.materials.filter(isPileMaterial) },
] as const;

const useLanguage = (): Language => (useTranslation().i18n.language === 'ru' ? 'ru' : 'en');

/** Piles of the materials library, under the standards they are from. */
export function PileSelect({
  value,
  onValue,
  usual,
  ...rest
}: {
  value: string;
  onValue: (id: string) => void;
  /** An empty choice with this label. */
  usual?: string;
  id?: string;
  'aria-label'?: string;
}) {
  const { t } = useTranslation('design');
  const lang = useLanguage();
  return (
    <NativeSelect className="[&>select]:font-sans" value={value} onChange={(e) => onValue(e.target.value)} {...rest}>
      {usual != null && <option value="">{usual}</option>}
      {LISTS.map((l) => (
        <optgroup key={l.id} label={t(`pileType.standards.${l.id}`)}>
          {l.piles.map((m) => (
            <option key={m.id} value={m.id}>
              {materialName(m, lang)}
            </option>
          ))}
        </optgroup>
      ))}
    </NativeSelect>
  );
}

/** Which piles the drawing is about, and how deep: what the 3D view shows and the order counts. */
export function PileTypeCard() {
  const { t } = useTranslation(['design', 'common']);
  const defaults = useProject((s) => s.design.defaults);
  const setDefaults = useProject((s) => s.setDefaults);
  const { piles } = useDesign();
  if (!piles.length) return null;
  const pile: PileMaterial = sheetPile(defaults, usualPile());
  const [depth, above] = [defaults.depth ?? PILE_DEPTH, defaults.above ?? PILE_ABOVE];
  const length = depth + above;
  const sold = pile.stock.find((l) => l >= length - 1);
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle>{t('pileType.title')}</CardTitle>
        <CardDescription>{t('pileType.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4">
        <Field label={t('pileType.pile')} htmlFor="pile-type">
          <PileSelect id="pile-type" value={pile.id} onValue={(id) => setDefaults({ pile: id })} />
        </Field>
        <FieldRow cols={2}>
          <Field label={t('pileType.depth')} htmlFor="pile-depth">
            <NumberInput id="pile-depth" value={depth} min={100} max={60_000} onValue={(v) => v != null && setDefaults({ depth: v })} />
          </Field>
          <Field label={t('pileType.above')} htmlFor="pile-above">
            <NumberInput id="pile-above" value={above} min={0} max={10_000} onValue={(v) => v != null && setDefaults({ above: v })} />
          </Field>
        </FieldRow>
        <p className="text-xs text-muted-foreground">
          {sold
            ? t('pileType.sold', { length: fmt(length, 0), sold: fmt(sold / 1000, 2) })
            : t('pileType.tooLong', { length: fmt(length, 0) })}{' '}
          {pile.source}
          {substanceOf(pile) === 'steel' ? '' : `. ${t('pileType.noHead')}`}
        </p>
      </CardContent>
    </Card>
  );
}
