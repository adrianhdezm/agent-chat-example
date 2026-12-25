import { BotIcon, GraduationCapIcon, PlugIcon, PlusIcon, SettingsIcon } from 'lucide-react';
import { useReducer } from 'react';
import { useNavigate } from 'react-router';

import type { Thread } from '@cortex/protocol';

import { ThreadStatusDot } from '~/components/thread-status-dot';
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '~/components/ui/command';
import { useSidebar } from '~/components/ui/sidebar';
import { titleOf } from '~/helpers/thread-title.helper';
import { t } from '~/i18n/i18n';
import { hasEveryWord } from '~/lib/has-every-word';
import { cn } from '~/lib/utils';
import { AGENTS_PATH, MCP_SERVERS_PATH, SETTINGS_PATH, SKILLS_PATH } from '~/paths';
import { useOpenThreadActions, useOpenThreadSummary } from '~/state/open-thread/open-thread.context';
import { useProjectList } from '~/state/project-list/project-list.context';
import { useThreadList } from '~/state/thread-list/thread-list.context';

const PAGES = [
  { path: AGENTS_PATH, name: 'common.agents', icon: BotIcon },
  { path: SKILLS_PATH, name: 'common.skills', icon: GraduationCapIcon },
  { path: MCP_SERVERS_PATH, name: 'common.mcpServers', icon: PlugIcon },
  { path: SETTINGS_PATH, name: 'common.settings', icon: SettingsIcon }
] as const;

/** How many threads there are to pick from before anything is typed. */
const RECENT = 6;

interface ThreadItemProps {
  readonly thread: Thread;
  /** The name of the project it is in, if any. */
  readonly project: string | undefined;
  readonly onSelect: () => void;
}

function ThreadItem({ thread, project, onSelect }: ThreadItemProps) {
  const { id, status } = thread;
  const title = titleOf(thread);
  const { isConnected } = useOpenThreadSummary();
  return (
    <CommandItem value={id} keywords={[title, project ?? '']} onSelect={onSelect}>
      <span className="flex size-4 shrink-0 items-center justify-center">
        {/* Out of touch with the server, the page cannot know. */}
        {isConnected && <ThreadStatusDot status={status} />}
      </span>
      <span className={cn('min-w-0 truncate', isConnected && status === 'finished' && 'font-semibold')}>{title}</span>
      {/* The slot takes the place of the item's check mark. */}
      <span data-slot="command-shortcut" className="ml-auto max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
        {project}
      </span>
      {isConnected && <span className="sr-only">{t(`threads.status.${status}`)}</span>}
    </CommandItem>
  );
}

interface SearchDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** Starts a thread, in the project if one is given. */
  readonly onCreate: (projectId?: string) => void;
}

/** What can be gone to from anywhere: the threads, by their title or their project, a new one, and the pages. */
export function SearchDialog({ isOpen, onOpenChange, onCreate }: SearchDialogProps) {
  const [query, edit] = useReducer((_query: string, next: string) => next, '');
  const { threads } = useThreadList();
  const { projects } = useProjectList();
  const { open } = useOpenThreadActions();
  const { setOpenMobile } = useSidebar();
  const navigate = useNavigate();
  const isSearching = query.trim() !== '';
  const targets = [undefined, ...(isSearching ? projects : [])];

  const handleOpenChange = (next: boolean): void => {
    onOpenChange(next);
    edit('');
  };

  const pick = (go: () => void) => (): void => {
    handleOpenChange(false);
    setOpenMobile(false);
    go();
  };

  return (
    <CommandDialog
      open={isOpen}
      onOpenChange={handleOpenChange}
      title={t('common.search')}
      description={t('search.hint')}
      className="top-4 sm:top-1/6 sm:max-w-lg"
    >
      <Command label={t('common.search')} filter={(_id, search, keywords = []) => (hasEveryWord(keywords.join(' '), search) ? 1 : 0)}>
        <CommandInput name="search" placeholder={t('search.placeholder')} value={query} onValueChange={edit} />
        <CommandList className="max-h-96">
          <CommandEmpty>{t('search.empty')}</CommandEmpty>
          <CommandGroup heading={isSearching ? t('common.threads') : t('search.recent')}>
            {(isSearching ? threads : threads.slice(0, RECENT)).map((thread) => (
              <ThreadItem
                key={thread.id}
                thread={thread}
                project={projects.find(({ id }) => id === thread.projectId)?.name}
                onSelect={pick(() => {
                  open(thread.id);
                })}
              />
            ))}
          </CommandGroup>
          <CommandGroup heading={t('common.actions')}>
            {targets.map((project) => {
              const name = project ? t('common.newThreadIn', { name: project.name }) : t('common.newThread');
              return (
                <CommandItem
                  key={project?.id ?? 'new'}
                  value={`new-${project?.id ?? ''}`}
                  keywords={[name]}
                  onSelect={pick(() => {
                    onCreate(project?.id);
                  })}
                >
                  <PlusIcon />
                  <span className="min-w-0 truncate">{name}</span>
                </CommandItem>
              );
            })}
            {PAGES.map(({ path, name, icon: Icon }) => (
              <CommandItem key={path} value={path} keywords={[t(name)]} onSelect={pick(() => void navigate(path))}>
                <Icon />
                {t(name)}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
