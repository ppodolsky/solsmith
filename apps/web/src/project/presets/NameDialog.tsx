import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '@/components/field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

/** Asks for the name of a preset; `about` says what is in it. */
export function NameDialog(p: { title: string; about?: string; name: string; onName: (name: string) => void; onClose: () => void }) {
  const { t } = useTranslation(['project', 'common']);
  const [name, setName] = useState(p.name);
  return (
    <Dialog open onOpenChange={(v) => !v && p.onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{p.title}</DialogTitle>
          <DialogDescription className={p.about ? '' : 'sr-only'}>{p.about ?? p.title}</DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            p.onName(name.trim());
            p.onClose();
          }}
        >
          <Field label={t('presets.name')} htmlFor="preset-name">
            <Input id="preset-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={p.onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {t('presets.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
