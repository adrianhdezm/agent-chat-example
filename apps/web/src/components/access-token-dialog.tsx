import { type SubmitEvent, useId } from 'react';

import type { AccessToken } from '@cortex/protocol';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { useAccessTokenForm } from '~/hooks/use-access-token-form';

interface AccessTokenFormProps {
  /** The token that is changed; none while one is made. */
  readonly token?: AccessToken | undefined;
  readonly onSaved: (token: AccessToken) => void;
}

function AccessTokenForm({ token, onSaved }: AccessTokenFormProps) {
  const { fields, status, error, edit, submit } = useAccessTokenForm(token, onSaved);
  const id = useId();

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    // The dialog can be asked for within another form, which React would tell of this one too.
    event.stopPropagation();
    void submit();
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          name="name"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="github-work"
          aria-describedby={`${id}-name-hint`}
          value={fields.name}
          onChange={(event) => {
            edit({ name: event.target.value });
          }}
          className="font-mono"
        />
        <p id={`${id}-name-hint`} className="text-sm text-muted-foreground">
          Lowercase letters, digits and hyphens.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-value`}>{token ? 'New token' : 'Token'}</Label>
        <Input
          id={`${id}-value`}
          name="value"
          type="password"
          // `off` would let a browser fill in a password it keeps for this page, which would then be saved as the token.
          autoComplete="new-password"
          spellCheck={false}
          aria-describedby={`${id}-value-hint`}
          value={fields.value}
          onChange={(event) => {
            edit({ value: event.target.value });
          }}
          className="font-mono"
        />
        <p id={`${id}-value-hint`} className="text-sm text-muted-foreground">
          {token?.isReadable === true
            ? 'Leave it empty to keep the saved one.'
            : 'The token or key alone. It is saved encrypted, and never shown again.'}
        </p>
      </div>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          {token ? 'Save' : 'Create'}
        </Button>
      </div>
    </form>
  );
}

interface AccessTokenDialogProps extends AccessTokenFormProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

/** Makes a token, or changes the one given. A click beside the dialog does not close it: what was typed would be lost. */
export function AccessTokenDialog({ token, onSaved, isOpen, onOpenChange }: AccessTokenDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange} disablePointerDismissal>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{token ? `Change ${token.name}` : 'New token'}</DialogTitle>
          <DialogDescription>
            {token ? 'Every header that includes it goes on with the new one.' : 'What lets Cortex in somewhere, for headers to include.'}
          </DialogDescription>
        </DialogHeader>
        <AccessTokenForm
          token={token}
          onSaved={(saved) => {
            onSaved(saved);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
