import { useEffect, useReducer, useRef } from 'react';

import { MessageFiles } from '~/components/message-files';
import { Bubble, BubbleContent } from '~/components/ui/bubble';
import { Message, MessageContent } from '~/components/ui/message';
import { UserMessageActions } from '~/components/user-message-actions';
import { UserMessageEditor } from '~/components/user-message-editor';
import { useReveal } from '~/hooks/use-reveal';
import { t } from '~/i18n/i18n';
import { useOpenThreadActions } from '~/state/open-thread/open-thread.context';
import type { SpokenMessage } from '~/state/open-thread/open-thread.reducer';

/** `left` once an edit was given up: the focus then goes back to the button that began it. */
type Editing = 'no' | 'yes' | 'left';

/**
 * A message of the user's: their words as they typed them, in a bubble on the right, under the files that go with it, with what can be done with it under it once
 * the server has it. A long one scrolls in its bubble, to leave room for the reply. While it is edited, a box takes the place of
 * the bubble, and the message stays where it is on the screen as the one gives way to the other.
 */
export function UserMessage({ message }: { readonly message: SpokenMessage }) {
  const { id, content, files = [], createdAt } = message;
  const { send } = useOpenThreadActions();
  const { hold } = useReveal();
  const [editing, setEditing] = useReducer((_editing: Editing, next: Editing) => next, 'no');
  const rowRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);

  // The row changes its height: without this the scroller puts the last question back at the top.
  const edit = (next: Editing): void => {
    if (rowRef.current) {
      hold(rowRef.current);
    }
    setEditing(next);
  };

  useEffect(() => {
    if (editing === 'left') {
      editRef.current?.focus();
    }
  }, [editing]);

  if (editing === 'yes' && id !== undefined) {
    return (
      <Message ref={rowRef} align="end">
        <MessageContent>
          <UserMessageEditor
            content={content}
            files={files}
            onCancel={() => {
              edit('left');
            }}
            onSave={(edited) => {
              send(edited, { files, rewindTo: id });
              edit('no');
            }}
          />
        </MessageContent>
      </Message>
    );
  }

  return (
    <Message ref={rowRef} align="end">
      <MessageContent>
        <span className="sr-only">{t('messages.you')} </span>
        {files.length > 0 && <MessageFiles files={files} />}
        {content !== '' && (
          <Bubble align="end" variant="muted">
            <BubbleContent className="max-h-[40dvh] overflow-y-auto wrap-anywhere whitespace-pre-wrap">{content}</BubbleContent>
          </Bubble>
        )}
        {id !== undefined && (
          <UserMessageActions
            messageId={id}
            content={content}
            createdAt={createdAt}
            editRef={editRef}
            onEdit={() => {
              edit('yes');
            }}
          />
        )}
      </MessageContent>
    </Message>
  );
}
