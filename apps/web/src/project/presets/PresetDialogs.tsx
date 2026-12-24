import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { View } from './built-in';
import { loadPreset, renamePreset, savePreset } from './collection';
import { useCounted } from './trial';
import { GeneratorEditor } from './GeneratorEditor';
import { NameDialog } from './NameDialog';
import type { Open } from './open';
import { PresetForm } from './PresetForm';
import { countsOf } from './run';

/** Dialogs that are a nicer form of a generator than the one made of its questions, by its id. */
export type OwnForms = Readonly<Record<string, ComponentType<{ onClose: () => void }>>>;

export default function PresetDialogs({ open, view, forms, onClose }: { open: Open; view: View; forms: OwnForms; onClose: () => void }) {
  const { t } = useTranslation('project');
  const counted = useCounted();
  switch (open.do) {
    case 'make': {
      const Form = forms[open.id];
      if (Form) return <Form onClose={onClose} />;
      const preset = loadPreset(open.id);
      return preset?.makes.kind === 'script' ? (
        <PresetForm preset={preset} source={preset.makes.source} view={view} onClose={onClose} />
      ) : null;
    }
    case 'remake':
      return <PresetForm preset={open.recipe} source={open.recipe.script} view={view} again={open.recipe} onClose={onClose} />;
    case 'write':
      return <GeneratorEditor {...(open.preset && { preset: open.preset })} view={view} onClose={onClose} />;
    case 'keep':
      return (
        <NameDialog
          title={t('presets.keepTitle')}
          about={counted(countsOf(open.kit))}
          name={open.name}
          onName={(name) => savePreset({ name, makes: { kind: 'objects', objects: open.kit } })}
          onClose={onClose}
        />
      );
    case 'rename':
      return (
        <NameDialog title={t('presets.renameTitle')} name={open.name} onName={(name) => renamePreset(open.id, name)} onClose={onClose} />
      );
  }
}
