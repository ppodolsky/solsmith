/** A number that matters, with what it is and a word more. */
export function Figure({ name, value, more }: { name: string; value: string; more?: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="font-mono text-lg font-semibold">{value}</dd>
      {more && <dd className="text-xs text-muted-foreground">{more}</dd>}
    </div>
  );
}
