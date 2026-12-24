import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { suitsPlace, TREATMENTS } from '@buildkit/framing';
import { Field } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { doing } from '@/project/store';
import { useMaterialLanguage } from '../model/derived';
import { useProtection, useWoodWords } from './words';

/** Where the selected wood stands and what it gets, with the choice of something else for it alone. */
export function WoodLine({ ids }: { ids: readonly string[] }) {
  const { t } = useTranslation('wood');
  const p = useProtection();
  const words = useWoodWords();
  const lang = useMaterialLanguage();
  const mine = ids.flatMap((id) => p.pieces.get(id) ?? []);
  if (!mine.length) return null;
  const groups = p.groups.filter((g) => g.ids.some((id) => ids.includes(id)));
  const [first] = groups;
  const chosen = new Set(mine.map((g) => g.own ?? ''));
  const now = chosen.size === 1 ? [...chosen][0]! : '';
  // what does not last in any of these places is not offered
  const offered = TREATMENTS.filter((x) => x === now || x === 'none' || mine.every((g) => suitsPlace(x, g.place.use)));
  return (
    <Fold title={t('title')} note={p.on && groups.length === 1 ? words.what(first!) : undefined} lazy>
      <ul className="space-y-1">
        {groups.map((g) => (
          <li key={`${g.why} ${g.base} ${g.out} ${g.in} ${g.own}`}>
            {words.why(g.why, Math.min(...mine.filter((x) => g.ids.includes(x.id)).map((x) => x.place.above)))} →{' '}
            {words.what(g, g.grade[lang])}
          </li>
        ))}
      </ul>
      {p.on ? (
        <Field label={t('piece.with')} htmlFor="w-own">
          <NativeSelect
            id="w-own"
            className="[&>select]:font-sans"
            value={now}
            onChange={(e) => doing.now('protect', { of: mine.map((g) => g.id), with: e.target.value || null })}
          >
            <option value="">{t('piece.usual')}</option>
            {offered.map((x) => (
              <option key={x} value={x}>
                {t(`name.${x}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : (
        <p>
          {t('piece.off')}{' '}
          <Link to="/modeling/order" state={{ to: 'wood' }} className="font-medium underline">
            {t('piece.open')}
          </Link>
        </p>
      )}
    </Fold>
  );
}
