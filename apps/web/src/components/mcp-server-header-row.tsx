import { KeyRoundIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useReducer } from 'react';

import type { McpServerHeader } from '@cortex/protocol';

import { AccessTokenDialog } from '~/components/access-token-dialog';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { t } from '~/i18n/i18n';
import { useAccessTokenList } from '~/state/access-token-list/access-token-list.context';

interface McpServerHeaderRowProps {
  readonly header: McpServerHeader;
  /** Its place among the others, from 1, which names its fields. */
  readonly number: string;
  readonly onEdit: (changes: Partial<McpServerHeader>) => void;
  readonly onRemove: () => void;
}

/** What the select has besides the tokens. No id of a token is either. */
const NO_TOKEN = 'none';
const NEW_TOKEN = 'new';

/** The token the header includes: one of those there are, none, or a new one, made without leaving the form. */
function TokenSelect({ header, number, onEdit }: Omit<McpServerHeaderRowProps, 'onRemove'>) {
  const { tokens } = useAccessTokenList();
  const [isMaking, setMaking] = useReducer((_isMaking: boolean, next: boolean) => next, false);
  const picked = tokens.find(({ id }) => id === header.tokenId);
  return (
    <>
      <Select
        name={`header-${number}-token`}
        value={header.tokenId ?? NO_TOKEN}
        onValueChange={(next) => {
          if (next === NEW_TOKEN) {
            setMaking(true);
          } else {
            onEdit({ tokenId: next === NO_TOKEN ? null : next });
          }
        }}
      >
        <SelectTrigger aria-label={t('mcp.tokenOfHeader', { number })} className="w-full min-w-0">
          <SelectValue>
            {header.tokenId === null ? (
              <span className="text-muted-foreground">{t('mcp.noToken')}</span>
            ) : (
              <>
                <KeyRoundIcon />
                <span className="truncate font-mono">{picked?.name ?? t('tokens.value')}</span>
              </>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            <SelectItem value={NO_TOKEN}>{t('mcp.noToken')}</SelectItem>
            {tokens.map(({ id, name }) => (
              <SelectItem key={id} value={id} className="font-mono">
                <KeyRoundIcon /> {name}
              </SelectItem>
            ))}
            <SelectItem value={NEW_TOKEN}>
              <PlusIcon /> {t('tokens.new')}
            </SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      <AccessTokenDialog
        isOpen={isMaking}
        onOpenChange={setMaking}
        onSaved={({ id }) => {
          onEdit({ tokenId: id });
        }}
      />
    </>
  );
}

/** A header of a server, to be filled in: its name, its text, and the token that follows it. */
export function McpServerHeaderRow({ header, number, onEdit, onRemove }: McpServerHeaderRowProps) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-lg border p-3">
      <div className="col-span-2 flex gap-2">
        <Input
          name={`header-${number}-name`}
          aria-label={t('mcp.nameOfHeader', { number })}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="X-Api-Key"
          value={header.name}
          onChange={(event) => {
            onEdit({ name: event.target.value });
          }}
          className="font-mono"
        />
        <Button type="button" variant="outline" size="icon" aria-label={t('mcp.removeHeader', { number })} onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </div>
      <Input
        name={`header-${number}-text`}
        aria-label={t('mcp.textOfHeader', { number })}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={t('mcp.text')}
        value={header.text}
        onChange={(event) => {
          onEdit({ text: event.target.value });
        }}
        className="font-mono"
      />
      <TokenSelect header={header} number={number} onEdit={onEdit} />
    </div>
  );
}
