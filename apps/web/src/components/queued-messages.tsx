import { ClockIcon } from 'lucide-react';

import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import { useOpenThread } from '~/state/open-thread/open-thread.context';

/**
 * Messages sent to the agent while it works, which wait for its turn to end. They are not rows: the scroller only adds rows. Past four
 * they scroll, with part of the fifth in sight.
 */
export function QueuedMessages() {
  const { queuedMessages } = useOpenThread();
  if (queuedMessages.length === 0) {
    return null;
  }

  return (
    <Trace role="list" aria-label="Queued messages" className="max-h-32 items-end overflow-y-auto">
      {queuedMessages.map(({ content, commandId }) => (
        <TraceLine key={commandId} role="listitem">
          <TraceIcon>
            <ClockIcon />
          </TraceIcon>
          <TraceTitle>{content}</TraceTitle>
          <TraceDescription>Queued</TraceDescription>
        </TraceLine>
      ))}
    </Trace>
  );
}
