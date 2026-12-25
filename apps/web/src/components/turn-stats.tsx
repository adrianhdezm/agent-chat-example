/** What a turn ran on and took, each apart from the next by the space between them. */
export function TurnStats({ stats }: { readonly stats: readonly string[] }) {
  return (
    <span className="flex flex-wrap gap-x-4 font-normal tabular-nums">
      {stats.map((stat) => (
        <span key={stat}>{stat}</span>
      ))}
    </span>
  );
}
