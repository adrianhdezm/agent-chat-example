import { ArrowUpIcon, PencilIcon, SquareIcon } from 'lucide-react';
import { type ClipboardEvent, type MouseEvent, type SubmitEvent, useId } from 'react';

import { MAX_MESSAGE_FILES, MAX_MESSAGE_LENGTH } from '@cortex/protocol';

import { AgentPicker } from '~/components/agent-picker';
import { AttachButton } from '~/components/attach-button';
import { DraftFiles } from '~/components/draft-files';
import { MessageInput } from '~/components/message-input';
import { MissingHarnessNote } from '~/components/missing-harness-note';
import { RunPicker } from '~/components/run-picker';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupText } from '~/components/ui/input-group';
import { useFileDrop } from '~/hooks/use-file-drop';
import { useMessageDraft } from '~/hooks/use-message-draft';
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

interface LimitNoteProps {
  readonly id: string;
  readonly isTooLong: boolean;
}

/** Why a draft cannot be sent: it is too long, or has too many files. Named by the box, so that a screen reader says it there too. */
function LimitNote({ id, isTooLong }: LimitNoteProps) {
  return (
    <InputGroupText id={id} role="alert" className="text-destructive">
      {isTooLong ? t('common.tooLongToSend', { limit: MAX_MESSAGE_LENGTH }) : t('files.tooMany', { limit: MAX_MESSAGE_FILES })}
    </InputGroupText>
  );
}

/** Around the whole thread, which stays in sight, while files are held over the page: dropped anywhere on it, they are uploaded. */
function DropFrame() {
  return (
    <div
      aria-hidden
      data-slot="drop-frame"
      className="pointer-events-none absolute inset-0 z-20 rounded-xl border-4 border-dashed border-signal"
    />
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

/** The files that are pasted. Cells or a part of a document come as a text, and as a picture of it too: there the text is meant. */
function pastedFiles({ files, types }: DataTransfer): readonly File[] {
  return types.includes('text/plain') && types.includes('text/html') ? [] : [...files];
}

/**
 * The message box: what is typed, the files and the choices that go with it, and the buttons that send it and stop the agent. A
 * message sent while the agent works waits for its turn, and one the server refuses comes back. One taken out of the queue to be
 * edited is in here until it is sent again, with what was being written set aside. Without a connection, or a login of what the
 * thread runs on, only sending has to wait. The draft stays in here, so that typing does not render the messages again, and the browser
 * keeps it for when the thread is opened again: it is mounted anew for each thread.
 */
export function MessageComposer({ threadId }: { readonly threadId: string }) {
  const { status, isConnected, editedMessage } = useOpenThread();
  const { draft, files, hasSetAside, isEmpty, isTooLong, hasTooManyFiles, isReady, isRecalled, edit, recall, ...change } =
    useMessageDraft(threadId);
  const isDropping = useFileDrop(change.addFiles);
  const id = useId();
  const [limitId, editingId, missingId] = [`${id}-limit`, `${id}-editing`, `${id}-missing`];
  const isOverLimit = isTooLong || hasTooManyFiles;
  const canReach = isConnected && status !== 'opening';
  const missing = useMissingHarness();
  const canSend = canReach && isReady && missing === null;

  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    if (canSend) {
      change.submit();
    }
  };

  // Back in the queue as it was, at its end: it was out of it meanwhile.
  const cancelEdit = (): void => {
    if (canReach) {
      change.cancelEdit();
    }
  };

  const handlePaste = (event: ClipboardEvent): void => {
    const pasted = pastedFiles(event.clipboardData);
    if (pasted.length > 0) {
      event.preventDefault();
      change.addFiles(pasted);
    }
  };

  return (
    <form onSubmit={handleSubmit} onPaste={handlePaste}>
      {missing !== null && <MissingHarnessNote id={missingId} harness={missing} />}
      <InputGroup className="rounded-2xl">
        {editedMessage !== null && <EditingNote id={editingId} hasSetAside={hasSetAside} canCancel={canReach} onCancel={cancelEdit} />}
        {files.length > 0 && <DraftFiles threadId={threadId} files={files} onRetry={change.retryFile} onRemove={change.removeFile} />}
        <MessageInput
          value={draft}
          onChange={edit}
          isRecalled={isRecalled}
          onRecall={recall}
          isInvalid={isTooLong}
          describedBy={[
            ...(missing === null ? [] : [missingId]),
            ...(isOverLimit ? [limitId] : []),
            ...(editedMessage === null ? [] : [editingId])
          ]}
          editedId={editedMessage?.commandId}
        />
        <InputGroupAddon align="block-end">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
            {/* In one line, also on a phone: a long name of an agent is cut short, never what it runs with. */}
            <div className="flex max-w-full min-w-0 items-center sm:gap-1">
              <AttachButton onPick={change.addFiles} />
              <AgentPicker />
              <RunPicker />
            </div>
            {isOverLimit && <LimitNote id={limitId} isTooLong={isTooLong} />}
          </div>
          <ComposerButtons hasDraft={!isEmpty} canSend={canSend} />
        </InputGroupAddon>
      </InputGroup>
      {isDropping && <DropFrame />}
    </form>
  );
}
