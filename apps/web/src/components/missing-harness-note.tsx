import { CircleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import { HARNESS_NAME, type HarnessId } from '@cortex/protocol';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { t } from '~/i18n/i18n';
import { HARNESSES_PATH } from '~/paths';
import { useAgentList } from '~/state/agent-list/agent-list.context';
import { statusOf } from '~/state/agent-list/agent-list.selectors';

interface MissingHarnessNoteProps {
  readonly id: string;
  readonly harness: HarnessId;
}

/** Over the message box, why nothing can be sent, and where that is put right. Named by the box, as its other notes. */
export function MissingHarnessNote({ id, harness }: MissingHarnessNoteProps) {
  const { harnesses } = useAgentList();
  const name = HARNESS_NAME[harness];
  return (
    <Alert className="mb-2">
      <CircleAlertIcon />
      <AlertDescription id={id}>
        {t(statusOf(harness, harnesses) === 'refused' ? 'harness.threadRefused' : 'harness.threadNotSetUp', { name })}{' '}
        <Link to={HARNESSES_PATH}>{t('harness.setUp', { names: name })}</Link>
      </AlertDescription>
    </Alert>
  );
}
