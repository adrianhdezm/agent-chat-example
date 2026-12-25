import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import type { Form } from '~/hooks/use-form';
import { t } from '~/i18n/i18n';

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
          {status === 'saved' && t('common.saved')}
        </p>
        {isChanged && (
          <Button type="button" variant="outline" onClick={discard}>
            {t('common.discardChanges')}
          </Button>
        )}
        {/* `disabled:` does not match a button that can still be focused. */}
        <Button type="submit" disabled={!isChanged || status === 'saving'} focusableWhenDisabled className="aria-disabled:opacity-50">
          {t('common.save')}
        </Button>
      </div>
    </>
  );
}
