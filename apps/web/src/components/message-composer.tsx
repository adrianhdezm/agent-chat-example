import { ArrowUpIcon, PencilIcon, SquareIcon } from 'lucide-react';
import { type MouseEvent, type SubmitEvent, useId } from 'react';

import { MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { AgentPicker } from '~/components/agent-picker';
import { MessageInput } from '~/components/message-input';
import { MissingHarnessNote } from '~/components/missing-harness-note';
import { RunPicker } from '~/components/run-picker';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText } from '~/components/ui/input-group';
import { useDraft } from '~/hooks/use-draft';
import { useMissingHarness } from '~/hooks/use-missing-harness';
import { t } from '~/i18n/i18n';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

const BUTTON_CLASS = 'rounded-full aria-disabled:pointer-events-none aria-disabled:opacity-50';

interface ComposerButtonsProps {
  readonly hasDraft: boolean;
  readonly canSend: boolean;
}

/**
 * Send, with Stop beside it while the agent works. Without a draft Stop takes the place of Send, which is otherwise always at the
 * end: a turn that ends under the pointer then leaves nothing there, rather than a Send.
 */
function ComposerButtons({ hasDraft, canSend }: ComposerButtonsProps) {
  const { status, isConnected } = useOpenThread();
  const { stop } = useOpenThreadActions();
  const isBusy = status === 'sending' || status === 'working' || status === 'stopping';
  const canStop = isConnected && status !== 'stopping';
  const isStop = isBusy && !hasDraft;

  const handleClick = (event: MouseEvent): void => {
    // One button does both, and changes under the pointer: the second click of a double one was not meant for what it is by then.
    if (event.detail > 1) {
      event.preventDefault();
    } else if (isStop) {
      stop();
    }
  };

  return (
    <div className="ml-auto flex items-center gap-2 self-end">
      {isBusy && hasDraft && (
        <InputGroupButton
          size="icon-sm"
          variant="outline"
          aria-label={t('common.stop')}
          disabled={!canStop}
          focusableWhenDisabled
          onClick={stop}
          className={BUTTON_CLASS}
        >
          <SquareIcon className="size-3 fill-current" />
        </InputGroupButton>
      )}
      {/* Focusable, as the group dims as a whole when anything in it has the `disabled` attribute. */}
      <InputGroupButton
        type={isStop ? 'button' : 'submit'}
        size="icon-sm"
        variant="default"
        aria-label={isStop ? t('common.stop') : t('messages.send')}
        disabled={isStop ? !canStop : !canSend}
        focusableWhenDisabled
        onClick={handleClick}
        className={BUTTON_CLASS}
      >
        {isStop ? <SquareIcon className="size-3 fill-current" /> : <ArrowUpIcon />}
      </InputGroupButton>
    </div>
  );
}

/** Why a draft cannot be sent. Named by the message box, so that a screen reader says it there too. */
function TooLongNote({ id }: { readonly id: string }) {
  return (
    <InputGroupText id={id} role="alert" className="text-destructive">
      {t('common.tooLongToSend', { limit: MAX_MESSAGE_LENGTH })}
    </InputGroupText>
  );
}

interface EditingNoteProps {
  readonly id: string;
  /** Whether a draft was set aside for the message. */
  readonly hasSetAside: boolean;
  readonly canCancel: boolean;
  readonly onCancel: () => void;
}

/**
 * Above the box while it holds a message taken out of the queue: sending says it again, in the wording it has by then, and
 * cancelling says it again as it was. Named by the box, so that a screen reader says it there too.
 */
function EditingNote({ id, hasSetAside, canCancel, onCancel }: EditingNoteProps) {
  return (
    <InputGroupAddon align="block-start" className="justify-between">
      <InputGroupText id={id} className="min-w-0">
        <PencilIcon />
        <span className="truncate">{hasSetAside ? t('messages.editingQueuedWithDraft') : t('messages.editingQueued')}</span>
      </InputGroupText>
      <InputGroupButton variant="ghost" disabled={!canCancel} focusableWhenDisabled onClick={onCancel} className={BUTTON_CLASS}>
        {t('messages.cancelEdit')}
      </InputGroupButton>
    </InputGroupAddon>
  );
}

/**
 * The message box: what is typed, what goes with it, and the buttons that send it and stop the agent. A message sent while the agent works waits for its
 * turn, and one the server refuses comes back. One taken out of the queue to be edited is in here until it is sent again, with what
 * was being written set aside. Without a connection, or a login of what the thread runs on, only sending has to wait. The draft stays in here, so that typing does not render
 * the messages again, and the browser keeps it for when the thread is opened again: it is mounted anew for each thread.
 */
export function MessageComposer({ threadId }: { readonly threadId: string }) {
  const { status, isConnected, refusedMessages, editedMessage } = useOpenThread();
  const { send } = useOpenThreadActions();
  const { draft, hasSetAside, isRecalled, edit, recall, clear } = useDraft(threadId, refusedMessages, editedMessage);
  const tooLongId = useId();
  const editingId = useId();
  const missingId = useId();
  const content = draft.trim();
  // Said here rather than cut off by `maxLength`, which would drop the end of a pasted text without a word.
  const isTooLong = content.length > MAX_MESSAGE_LENGTH;
  const canReach = isConnected && status !== 'opening';
  const missing = useMissingHarness();
  const canSend = canReach && content !== '' && !isTooLong && missing === null;

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (canSend) {
      send(content);
      clear();
    }
  };

  // Back in the queue as it was, at its end: it was out of it meanwhile.
  const cancelEdit = (): void => {
    if (canReach && editedMessage !== null) {
      send(editedMessage.content);
      clear();
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {missing !== null && <MissingHarnessNote id={missingId} harness={missing} />}
      <InputGroup className="rounded-2xl">
        {editedMessage !== null && <EditingNote id={editingId} hasSetAside={hasSetAside} canCancel={canReach} onCancel={cancelEdit} />}
        <MessageInput
          value={draft}
          onChange={edit}
          isRecalled={isRecalled}
          onRecall={recall}
          isInvalid={isTooLong}
          describedBy={[
            ...(missing === null ? [] : [missingId]),
            ...(isTooLong ? [tooLongId] : []),
            ...(editedMessage === null ? [] : [editingId])
          ]}
          editedId={editedMessage?.commandId}
        />
        <InputGroupAddon align="block-end">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
            {/* In one line, also on a phone: a long name of an agent is cut short, never what it runs with. */}
            <div className="flex max-w-full min-w-0 items-center gap-1">
              <AgentPicker />
              <RunPicker />
            </div>
            {isTooLong && <TooLongNote id={tooLongId} />}
          </div>
          <ComposerButtons hasDraft={content !== ''} canSend={canSend} />
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
