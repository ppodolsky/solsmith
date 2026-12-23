import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { at as pointAt, containerBox, freeSpot, type ContainerHeight } from '@buildkit/framing';
import { CONTAINER_TYPES, type ContainerType } from '@buildkit/pile-field';
import { useUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { doing, find, useProject } from '@/project/store';
import { Choice, FormDialog, Len, Part } from './form';

export function ContainerDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const [type, setType] = useState<ContainerType>('20');
  const [height, setHeight] = useState<ContainerHeight>('standard');
  const [at, setAt] = useState(() => freeSpot(useProject.getState().model.items, find));
  const [clamps, setClamps] = useState<'none' | 'top' | 'all'>('none');
  const add = () => {
    const { name } = containerBox('', type, height, at);
    const withClamps = clamps !== 'none' && { clamps, clampsName: t('container.clampsOf', { name }) };
    const id = doing.now('container', { size: type, height, at: pointAt(at), ...withClamps }) as string;
    useEditor.getState().select([id]);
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
