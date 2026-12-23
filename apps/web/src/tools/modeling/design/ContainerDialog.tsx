import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { containerBox, cornerClamps, type ContainerHeight } from '@buildkit/framing';
import { CONTAINER_TYPES, type ContainerType } from '@buildkit/pile-field';
import { uid } from '@/lib/id';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { useFraming } from '../model/store';
import { freeSpot } from './start';
import { Choice, FormDialog, Len, Part } from './form';

export function ContainerDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const [type, setType] = useState<ContainerType>('20');
  const [height, setHeight] = useState<ContainerHeight>('standard');
  const [at, setAt] = useState(() => freeSpot(useFraming.getState().model.items));
  const [clamps, setClamps] = useState<'none' | 'top' | 'all'>('none');
  const add = () => {
    const box = containerBox(uid('b'), type, height, at);
    if (clamps === 'none') useFraming.getState().edit((items) => [...items, box]);
    else
      useFraming.getState().addGenerated(cornerClamps(box, clamps, `clamps-${box.id}`, t('container.clampsOf', { name: box.name })), [box]);
    useEditor.getState().select([box.id]);
    onClose();
  };
  return (
    <FormDialog
      title={t('container.title')}
      description={t('container.description')}
      error={null}
      submit={t('add.submit')}
      onSubmit={add}
      onClose={onClose}
    >
      <Part title={t('container.size')}>
        <Choice
          id="c-type"
          label={t('container.type')}
          value={type}
          onValue={setType}
          options={CONTAINER_TYPES.map((c) => ({ value: c, label: `${c}′` }))}
        />
        <Choice
          id="c-height"
          label={t('container.height')}
          value={height}
          onValue={setHeight}
          options={(['standard', 'high'] as const).map((h) => ({ value: h, label: t(`container.heights.${h}`) }))}
        />
        <Choice
          id="c-clamps"
          label={t('container.clamps')}
          value={clamps}
          onValue={setClamps}
          options={(['none', 'top', 'all'] as const).map((c) => ({ value: c, label: t(`container.clampsAt.${c}`) }))}
        />
      </Part>
      <Part title={t('add.position')} note={`${u.bare(at.x)}, ${u.bare(at.y)}, ${u.bare(at.z)}`}>
        {(['x', 'y', 'z'] as const).map((k) => (
          <Len
            key={k}
            id={`c-${k}`}
            label={k.toUpperCase()}
            value={at[k]}
            min={-100_000}
            max={100_000}
            onValue={(v) => setAt({ ...at, [k]: v })}
          />
        ))}
      </Part>
    </FormDialog>
  );
}
