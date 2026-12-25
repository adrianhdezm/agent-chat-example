import type { ProjectUsage, UsagePart } from '~/helpers/project-usage.helper';
import { formatTokenCount } from '~/helpers/turn.helper';
import { cn } from '~/lib/utils';

const KINDS: Record<UsagePart['kind'], { readonly name: string; readonly color: string }> = {
  input: { name: 'Input', color: 'bg-chart-1' },
  output: { name: 'Output', color: 'bg-chart-2' },
  cacheWrite: { name: 'Cache write', color: 'bg-chart-3' },
  cacheRead: { name: 'Cache read', color: 'bg-chart-4' }
};

/** What the tokens were, as the parts of one bar, and each part by its name with how many it was. */
export function UsageBreakdown({ parts }: Pick<ProjectUsage, 'parts'>) {
  return (
    <div className="flex flex-col gap-4">
      {/* The list below says the same in words. */}
      <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {parts
          .filter(({ tokens }) => tokens > 0)
          .map(({ kind, tokens }) => (
            // However small a part is, it can be seen.
            <div key={kind} className={cn('min-w-0.5 basis-0', KINDS[kind].color)} style={{ flexGrow: tokens }} />
          ))}
      </div>
      <dl className="flex flex-col gap-2 text-sm">
        {parts
          .filter(({ tokens }) => tokens > 0)
          .map(({ kind, tokens }) => (
            <div key={kind} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', KINDS[kind].color)} />
              <dt className="flex-1">{KINDS[kind].name}</dt>
              <dd className="text-muted-foreground tabular-nums">{formatTokenCount(tokens)}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
