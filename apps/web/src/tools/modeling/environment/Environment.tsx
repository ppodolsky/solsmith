import '../strings';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useProject } from '@/project/store';
import { SiteForm } from '../loads/SiteCard';
import { setSite } from '../loads/site';
import { idOf, nameOf, startModel, startPreset, usePresets } from '../model/presets';
import { OtherSurroundings } from '../model/surroundings';
import { useMaterialLanguage } from '../model/derived';
import { differsIn, goAlong, makeDefault } from './defaults';
import { Materials } from './Materials';
import { Sizes } from './Sizes';
import { useSizeChoice } from './sizeChoice';
import { SwapDialog } from './SwapDialog';

/** What is built in: whose sizes and materials there are to buy, and the place it has to stand up to. */
export default function Environment({ of }: { of: 'defaults' | 'project' }) {
  return of === 'defaults' ? <Defaults /> : <OfProject />;
}

/** What new projects start with. */
function Defaults() {
  const { t } = useTranslation('framing');
  const { own, standard, site, setStandard, setSite: setOwnSite } = usePresets();
  // the preset is looked up among the own ones, so a change of those counts too
  const preset = useMemo(startPreset, [own, standard]);
  useEffect(() => {
    const before = startModel();
    return () => goAlong(before);
  }, []);
  return (
    <OtherSurroundings value={{ preset, site: site ?? undefined, customMaterials: [], currency: '', setSite: setOwnSite }}>
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">{t('environment.defaults')}</p>
        <Market>
          <Sizes onChoose={(to) => setStandard(idOf(to))} canDelete />
          <Materials />
        </Market>
        <Place />
      </div>
    </OtherSurroundings>
  );
}

/** What the open project has of its own. */
function OfProject() {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const model = useProject((s) => s.model);
  usePresets(); // what it is compared with
  const usual = startModel();
  const { asked, choose, answer, leave } = useSizeChoice();
  const [toTake, toKeep] = [differsIn(usual, model), differsIn(model, usual)];
  return (
    <div className="space-y-5">
      {/* both always there, so that nothing below them moves while it is being changed */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!toTake.sizes && !toTake.place}
          onClick={() => {
            if (toTake.place) setSite(usual.site!);
            if (toTake.sizes) choose(usual.preset);
          }}
        >
          {t('environment.take')}
        </Button>
        <Button variant="outline" size="sm" disabled={!toKeep.sizes && !toKeep.place} onClick={() => makeDefault(model)}>
          {t('environment.keep')}
        </Button>
      </div>
      <Market>
        <Sizes onChoose={choose} />
        <Materials canAdd />
      </Market>
      <Place />
      {asked && <SwapDialog name={nameOf(asked.to, lang)} changes={asked.changes} onClose={leave} onChoose={answer} />}
    </div>
  );
}

const Market = ({ children }: { children: ReactNode }) => (
  <Group title={useTranslation('framing').t('environment.market')}>{children}</Group>
);
const Place = () => (
  <Group title={useTranslation('loads').t('site.title')}>
    <SiteForm />
  </Group>
);

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3 border-t pt-4" aria-label={title}>
    <h3 className="text-sm font-semibold">{title}</h3>
    {children}
  </section>
);
