import type { ReactNode } from 'react';

import { PageHeader } from '~/components/page-header';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '~/components/ui/empty';
import { SidebarInset } from '~/components/ui/sidebar';

interface NoticeProps {
  /** One of `pictures.tsx`. */
  readonly picture: ReactNode;
  readonly title: string;
  readonly description: ReactNode;
  /** What leads on from here. */
  readonly children?: ReactNode;
}

/** A picture and a few words where a page has nothing of its own to show: the welcome, or why it cannot be shown. */
export function Notice({ picture, title, description, children }: NoticeProps) {
  return (
    <Empty className="gap-6">
      <EmptyMedia className="mb-0 w-full">{picture}</EmptyMedia>
      <EmptyHeader>
        <EmptyTitle className="text-xl">
          <h1>{title}</h1>
        </EmptyTitle>
        <EmptyDescription className="wrap-anywhere">{description}</EmptyDescription>
      </EmptyHeader>
      {children !== undefined && <EmptyContent className="flex-row flex-wrap justify-center">{children}</EmptyContent>}
    </Empty>
  );
}

/** A notice beside the sidebar. The URL stays as it was, so that a mistake in it can be seen. */
export function NoticePage(props: NoticeProps) {
  return (
    <SidebarInset className="min-w-0">
      <PageHeader>{null}</PageHeader>
      <Notice {...props} />
    </SidebarInset>
  );
}
