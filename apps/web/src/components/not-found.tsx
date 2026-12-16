import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { PageHeader } from '~/components/page-header';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { SidebarInset } from '~/components/ui/sidebar';

interface NotFoundProps {
  /** What was looked for. */
  readonly icon: LucideIcon;
  readonly title: string;
  /** Why it may not be there. */
  readonly description: ReactNode;
  /** The links that lead on. */
  readonly children: ReactNode;
}

/** The page shown in place of one that is not there. The URL stays as it was, so that a mistake in it can be seen. */
export function NotFound({ icon: Icon, title, description, children }: NotFoundProps) {
  return (
    <SidebarInset className="min-w-0">
      <PageHeader>{null}</PageHeader>
      <Empty className="gap-6">
        <EmptyMedia aria-hidden="true" className="relative mb-0 size-28">
          <span className="absolute inset-6 -translate-x-8 -rotate-12 rounded-2xl border border-dashed bg-muted/40" />
          <span className="absolute inset-6 translate-x-8 rotate-12 rounded-2xl border border-dashed bg-muted/40" />
          <span className="relative flex size-20 items-center justify-center rounded-2xl border bg-background shadow-sm">
            <Icon className="size-8 text-muted-foreground" />
          </span>
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle className="text-xl">
            <h1>{title}</h1>
          </EmptyTitle>
          <EmptyDescription className="wrap-anywhere">{description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">{children}</EmptyContent>
      </Empty>
    </SidebarInset>
  );
}
