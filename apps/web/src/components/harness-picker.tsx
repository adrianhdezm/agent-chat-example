import { type HarnessId, harnessIdSchema } from '@agent-chat/protocol';

import { InputGroupText } from '~/components/ui/input-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { hasMessages } from '~/lib/open-thread';

const HARNESS_NAME: Record<HarnessId, string> = { claude: 'Claude', codex: 'Codex' };

/**
 * Which agent runs the open thread. It can be changed until the first message, which takes the choice to the server; from then on a
 * label says the thread's own. One the server has no credentials for shows, and cannot be picked.
 */
export function HarnessPicker() {
  const { threads, harnesses } = useThreadList();
  const openThread = useOpenThread();
  const thread = threads.find(({ id }) => id === openThread.threadId);
  if (!thread || !harnesses) {
    return null;
  }
  // No longer a control: a disabled one would dim the whole message box.
  if (hasMessages(openThread)) {
    return (
      <InputGroupText>
        <span className="sr-only">Agent: </span>
        {HARNESS_NAME[thread.harness]}
      </InputGroupText>
    );
  }

  return (
    <Select
      value={openThread.chosenHarness ?? thread.harness}
      items={HARNESS_NAME}
      onValueChange={(next) => {
        const harness = harnessIdSchema.safeParse(next);
        if (harness.success) {
          openThread.chooseHarness(harness.data);
        }
      }}
    >
      <SelectTrigger size="sm" aria-label="Agent" className="rounded-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {harnesses.harnesses.map(({ id, isAvailable }) => (
          <SelectItem key={id} value={id} disabled={!isAvailable}>
            {HARNESS_NAME[id]}
            {!isAvailable && <span className="text-muted-foreground">not set up</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
