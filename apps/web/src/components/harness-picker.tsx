import { harnessIdSchema } from '@agent-chat/protocol';

import { HarnessIcon } from '~/components/harness-icon';
import { InputGroupText } from '~/components/ui/input-group';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '~/components/ui/select';
import { useOpenThread } from '~/contexts/open-thread-context';
import { useThreadList } from '~/contexts/thread-list-context';
import { HARNESS_NAME } from '~/lib/harness-name';
import { hasMessages } from '~/lib/open-thread';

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
      // Where the picker had its icon and name, so that nothing moves as the first message is sent.
      <InputGroupText className="h-8 gap-1.5 pl-[5px] font-medium">
        <HarnessIcon harness={thread.harness} />
        <span className="sr-only">Agent: </span>
        {HARNESS_NAME[thread.harness]}
      </InputGroupText>
    );
  }

  const chosen = openThread.chosenHarness ?? thread.harness;
  return (
    <Select
      value={chosen}
      items={HARNESS_NAME}
      onValueChange={(next) => {
        const harness = harnessIdSchema.safeParse(next);
        if (harness.success) {
          openThread.chooseHarness(harness.data);
        }
      }}
    >
      <SelectTrigger
        aria-label="Agent"
        className="-ml-1 rounded-full border-transparent px-2 font-medium hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted"
      >
        <SelectValue>
          <HarnessIcon harness={chosen} />
          {HARNESS_NAME[chosen]}
        </SelectValue>
      </SelectTrigger>
      <SelectContent side="top" align="start" sideOffset={8} alignItemWithTrigger={false} className="w-60 rounded-xl p-1.5">
        <SelectGroup className="p-0">
          <SelectLabel className="px-2.5 pt-1.5 pb-2">Agent for this whole thread</SelectLabel>
          {harnesses.harnesses.map(({ id, isAvailable }) => (
            <SelectItem key={id} value={id} disabled={!isAvailable} className="rounded-lg py-2 pr-9 pl-2.5">
              <HarnessIcon harness={id} className="mt-0.5" />
              <span className="font-medium">{HARNESS_NAME[id]}</span>
              {/* The space is for a screen reader, which would run the two together. */}
              {!isAvailable && <span className="text-muted-foreground"> Not set up</span>}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
