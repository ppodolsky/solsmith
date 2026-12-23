import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/** The same project flat or in space: piles and containers go along both ways. */
export function ViewSwitch({ value }: { value: '2d' | '3d' }) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const go = async (to: string) => {
    if (!to || to === value || busy) return;
    setBusy(true);
    try {
      // both editors' models come only when the switch is used
      const sync = await import('./sync');
      if (to === '3d') sync.to3d();
      else sync.to2d();
      await navigate(to === '3d' ? '/modeling/design' : '/drawing/design');
    } finally {
      setBusy(false);
    }
  };
  return (
    <ToggleGroup type="single" variant="outline" value={value} onValueChange={(v) => void go(v)} aria-label={t('view.label')}>
      <ToggleGroupItem value="2d" className="px-3 font-semibold" aria-label={t('view.to2d')} disabled={busy}>
        2D
      </ToggleGroupItem>
      <ToggleGroupItem value="3d" className="px-3 font-semibold" aria-label={t('view.to3d')} disabled={busy}>
        3D
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
