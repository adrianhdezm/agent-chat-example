import { ClockIcon } from 'lucide-react';

import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from '~/components/ui/trace';
import { useOpenThread } from '~/contexts/open-thread-context';

/** Messages sent to the agent while it works, which wait for its turn to end. They are not rows: the scroller only adds rows. */
export function QueuedMessages() {
  const { queuedMessages } = useOpenThread();
  if (queuedMessages.length === 0) {
    return null;
  }

  return (
    <Trace role="list" aria-label="Queued messages" className="items-end">
      {queuedMessages.map((content, index) => (
        <TraceLine key={index} role="listitem" status="pending">
          <TraceIcon>
            <ClockIcon />
          </TraceIcon>
          <TraceTitle>{content}</TraceTitle>
          <TraceDescription>waits for the agent</TraceDescription>
        </TraceLine>
      ))}
    </Trace>
  );
}
