import { GitMergeIcon, GitPullRequestClosedIcon, GitPullRequestDraftIcon, GitPullRequestIcon, type LucideIcon } from 'lucide-react';

import type { PullRequestState as State } from '@cortex/protocol';

import { cn } from '~/lib/utils';

const LOOKS: Record<State, { readonly Icon: LucideIcon; readonly color: string; readonly name: string }> = {
  draft: { Icon: GitPullRequestDraftIcon, color: 'text-muted-foreground', name: 'Draft' },
  ready: { Icon: GitPullRequestIcon, color: 'text-success', name: 'Ready' },
  merged: { Icon: GitMergeIcon, color: 'text-merged', name: 'Merged' },
  closed: { Icon: GitPullRequestClosedIcon, color: 'text-destructive', name: 'Closed' }
};

interface PullRequestStateProps {
  readonly state: State;
  /** For the word. */
  readonly className?: string;
}

/** How far a pull request is: a word, after the icon and in the colour GitHub has for it. */
export function PullRequestState({ state, className }: PullRequestStateProps) {
  const { Icon, color, name } = LOOKS[state];
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <Icon className={color} />
      <span className={cn('text-xs font-normal', color, className)}>{name}</span>
    </span>
  );
}
