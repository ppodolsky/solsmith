import { useTranslation } from 'react-i18next';
import { guessSubject, subjectOf, type Panel } from '@buildkit/framing';
import { FLOOR_USES, SUBJECTS, type FloorUse, type Subject } from '@buildkit/norms';
import { Choice } from '../design/form';
import { setItems } from '../model/actions';
import { findIn, useProject } from '@/project/store';
import { useRegulated } from './site';

/** What the picked surfaces are to a building code, and what a floor is for. */
export function SubjectFields({ panels }: { panels: readonly Panel[] }) {
  const { t } = useTranslation('loads');
  const model = useProject((s) => s.model);
  const find = findIn(model);
  const ids = panels.map((p) => p.id);
  const guesses = new Set(panels.map((p) => guessSubject(p, model, find)).filter((g) => g != null));
  const guess = [...guesses].map((g) => t(`is.${g}`)).join(', ') || t('is.autoNone');
  const said = new Set(panels.map((p) => p.is));
  // the lining under joists stands for the attic over them
  const levels = useRegulated().filter((r) => r.subject === 'floor');
  const on = (p: Panel) => levels.find((r) => r.ids.includes(p.id));
  const floors = panels.filter((p) => subjectOf(p, model, find) === 'floor' || on(p));
  return (
    <>
      <Choice<Subject | 'none' | 'auto'>
        id="p-is"
        label={t('is.label')}
        value={said.size === 1 ? ([...said][0] ?? 'auto') : 'auto'}
        onValue={(v) => setItems(ids, { countsAs: v === 'auto' ? null : v })}
        options={[
          { value: 'auto', label: t('is.auto', { name: guess }) },
          ...SUBJECTS.map((s) => ({ value: s, label: t(`is.${s}`) })),
          { value: 'none', label: t('is.none') },
        ]}
      />
      {floors.length > 0 && (
        <Choice<FloorUse>
          id="p-use"
          label={t('use.label')}
          value={floors[0]!.use ?? on(floors[0]!)?.surface.use ?? 'home'}
          onValue={(use) => setItems(ids, { usedAs: use })}
          options={FLOOR_USES.map((u) => ({ value: u, label: t(`use.${u}`) }))}
        />
      )}
    </>
  );
}
