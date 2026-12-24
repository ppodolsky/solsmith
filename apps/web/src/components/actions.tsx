import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/** Something that can be done with what is selected. */
export interface Action {
  readonly id: string;
  readonly icon: LucideIcon;
  readonly label: string;
  /** Left out where there are `ways` to choose from. */
  readonly run?: () => void;
  readonly ways?: readonly Omit<Action, 'ways'>[];
  /** It stays in its place, so that the others stay in theirs. */
  readonly isOff?: boolean;
  /** It takes something away: the last one, in red. */
  readonly isDestructive?: boolean;
}

/** Actions in rows of three, always all of them and in the same order. */
export function ActionButtons({ actions, label }: { actions: readonly Action[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-1.5">
      {actions.map((a) => (
        <ActionButton key={a.id} {...a} />
      ))}
    </div>
  );
}

function ActionButton({ icon: Icon, label, run, ways, isOff, isDestructive }: Action) {
  const button = (
    <Button
      variant="outline"
      size="sm"
      disabled={isOff}
      onClick={run}
      className={cn(
        'h-9 min-w-0 gap-1.5 px-1.5! text-xs max-sm:gap-1 max-sm:px-1!',
        isDestructive && 'text-destructive hover:text-destructive',
      )}
    >
      <Icon /> <span className="truncate">{label}</span>
    </Button>
  );
  if (!ways || isOff) return button;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {ways.map(({ id, icon: WayIcon, label: way, run: go }) => (
          <DropdownMenuItem key={id} onSelect={go}>
            <WayIcon /> {way}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
