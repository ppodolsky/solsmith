import { cn } from '@/lib/utils';

/** Numbers in columns, the first one says what each row is; on a narrow screen it slides sideways. */
export function NumberTable({
  head,
  rows,
}: {
  head: readonly string[];
  rows: readonly { readonly name: string; readonly cells: readonly string[]; readonly isMine?: boolean }[];
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full text-right text-xs">
        <thead>
          <tr className="border-b align-bottom text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={cn('py-1.5 font-medium', i ? 'pl-3' : 'text-left')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.name} aria-current={r.isMine || undefined} className={cn('border-b last:border-0', r.isMine && 'font-semibold')}>
              <th scope="row" className={cn('py-1 text-left font-sans', !r.isMine && 'font-normal')}>
                {r.name}
              </th>
              {r.cells.map((c, i) => (
                <td key={head[i + 1]} className="py-1 pl-3 whitespace-nowrap">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
