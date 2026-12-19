import { GlobeIcon, PlusIcon } from 'lucide-react';
import { type KeyboardEvent, useId, useReducer } from 'react';

import { RemovableList } from '~/components/removable-list';
import { SettingRow } from '~/components/setting-row';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { WEBSITE_GROUPS, addWebsites, gitHubsOf, hasWebsites, readWebsite } from '~/helpers/website.helper';

interface EnvironmentNetworkProps {
  readonly websites: readonly string[];
  readonly onEdit: (websites: readonly string[]) => void;
}

interface Draft {
  readonly address: string;
  readonly error: string | null;
}

/** Where a website is typed. Enter adds it, as the whole form would be saved otherwise. */
function AddWebsite({ onAdd }: { readonly onAdd: (website: string) => void }) {
  const [{ address, error }, setDraft] = useReducer((_draft: Draft, next: Draft) => next, { address: '', error: null });
  const errorId = useId();

  const add = (): void => {
    const read = readWebsite(address);
    if ('error' in read) {
      setDraft({ address, error: read.error });
      return;
    }
    onAdd(read.website);
    setDraft({ address: '', error: null });
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      add();
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          aria-label="Website"
          name="website"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="example.com or *.example.com"
          value={address}
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : errorId}
          onChange={(event) => {
            setDraft({ address: event.target.value, error: null });
          }}
          onKeyDown={handleKeyDown}
        />
        <Button type="button" variant="outline" aria-label="Add website" onClick={add}>
          <PlusIcon /> Add
        </Button>
      </div>
      {error !== null && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** The websites the agents' commands can reach: off when there are none. */
export function EnvironmentNetwork({ websites, onEdit }: EnvironmentNetworkProps) {
  const missing = WEBSITE_GROUPS.filter((group) => !hasWebsites(websites, group.websites));
  return (
    <SettingRow title="Network access" summary={websites.length === 0 ? 'Off' : `Only ${websites.join(', ')}`}>
      <p className="text-sm text-muted-foreground">
        Agents&apos; commands reach these websites and nothing else, also not this machine. It does not limit the setup script, or the
        agents&apos; own web search and page reading. An agent can send what it reads to any website you allow. Codex cannot reach a website
        on a private address, as behind a VPN; Claude can.
      </p>
      <RemovableList
        label="Websites"
        items={websites}
        icon={<GlobeIcon aria-hidden="true" />}
        onRemove={(website) => {
          onEdit(websites.filter((other) => other !== website));
        }}
      />
      <AddWebsite
        onAdd={(website) => {
          onEdit(addWebsites(websites, [website]));
        }}
      />
      {missing.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {missing.map((group) => (
            <Button
              key={group.name}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onEdit(addWebsites(websites, group.websites));
              }}
            >
              <PlusIcon /> {group.name}
            </Button>
          ))}
        </div>
      )}
    </SettingRow>
  );
}

interface GitHubIsOffProps extends EnvironmentNetworkProps {
  /** By their full names. */
  readonly repositories: readonly string[];
}

/** Says that agents can only commit in the repositories, while the GitHub they are on is not allowed, and has it allowed at once. */
export function GitHubIsOff({ repositories, websites, onEdit }: GitHubIsOffProps) {
  return gitHubsOf(repositories)
    .filter((gitHub) => !hasWebsites(websites, gitHub.websites))
    .map((gitHub) => (
      <div
        key={gitHub.name}
        className="flex flex-col gap-3 rounded-xl border p-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <p className="min-w-0 wrap-anywhere text-muted-foreground">
          Agents can commit, but not push or open pull requests: their commands cannot reach {gitHub.name}.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-w-full self-start sm:self-auto"
          onClick={() => {
            onEdit(addWebsites(websites, gitHub.websites));
          }}
        >
          <span className="truncate">Allow {gitHub.name}</span>
        </Button>
      </div>
    ));
}
