import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const PLACES = { '2d': '/drawing/design', '3d': '/modeling/design' } as const;

/** The same project from above or in space. */
export function ViewSwitch({ value }: { value: keyof typeof PLACES }) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const go = (to: string) => {
    if (to && to !== value) void navigate(PLACES[to as keyof typeof PLACES]);
  };
  return (
    <ToggleGroup type="single" variant="outline" value={value} onValueChange={go} aria-label={t('view.label')}>
      <ToggleGroupItem value="2d" className="px-3 font-semibold" aria-label={t('view.to2d')}>
        2D
      </ToggleGroupItem>
      <ToggleGroupItem value="3d" className="px-3 font-semibold" aria-label={t('view.to3d')}>
        3D
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
