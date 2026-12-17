import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import type { Form } from '~/hooks/use-form';

type FormActionsProps = Pick<Form<object>, 'status' | 'error' | 'isChanged' | 'discard'>;

/** The end of a form over something that is saved: why it could not be, whether it is, and the buttons. */
export function FormActions({ status, error, isChanged, discard }: FormActionsProps) {
  return (
    <>
      {error !== null && (
        <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-2">
        <p role="status" className="mr-auto text-sm text-muted-foreground">
          {status === 'saved' && 'Saved'}
        </p>
        {isChanged && (
          <Button type="button" variant="outline" onClick={discard}>
            Discard changes
          </Button>
        )}
        {/* `disabled:` does not match a button that can still be focused. */}
        <Button type="submit" disabled={!isChanged || status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          Save
        </Button>
      </div>
    </>
  );
}
