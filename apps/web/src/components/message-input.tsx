import { type KeyboardEvent, useEffect, useId, useRef } from 'react';

import type { ThreadSkill } from '@cortex/protocol';

import { SkillMenu } from '~/components/skill-menu';
import { InputGroupTextarea } from '~/components/ui/input-group';
import { useRecall } from '~/hooks/use-recall';
import { useSkillMenu } from '~/hooks/use-skill-menu';
import { useThreadSkills } from '~/hooks/use-thread-skills';
import { t } from '~/i18n/i18n';
import { useOpenThread, useOpenThreadActions } from '~/state/open-thread/open-thread.context';

interface MessageInputProps {
  readonly value: string;
  readonly onChange: (text: string) => void;
  /** Whether an earlier message is in it, as it was said. */
  readonly isRecalled: boolean;
  /** Puts the message before or after that one in it, of those that were sent. */
  readonly onRecall: (messages: readonly string[], step: -1 | 1) => void;
  readonly isInvalid: boolean;
  /** The ids of what says something of what is typed, for a screen reader to say there too. */
  readonly describedBy: readonly string[];
  /** The id of the `send` of a message from the queue that was put in to be edited, while one is. */
  readonly editedId: string | undefined;
}

const NO_SKILLS: readonly ThreadSkill[] = [];

/**
 * Where a message is typed, in the message box. Enter sends, Shift+Enter starts a new line, and Escape stops the agent. It is ready
 * to type in once the thread is open, and again, at the end of the text, when a message from the queue is put in. Without a
 * connection it stays as it is: disabled, it would lose the cursor, and what is typed.
 *
 * A `/` that starts a word opens the menu of the thread's skills over the box, which then has the arrows, Enter, Tab and Escape
 * until a skill is picked or the menu is closed: see `useSkillMenu`.
 *
 * In an empty box the arrows bring back the messages sent in this thread: see `useRecall`. No menu opens on a skill one of them calls.
 */
export function MessageInput({ value, onChange, isRecalled, onRecall, isInvalid, describedBy, editedId }: MessageInputProps) {
  const { status, isConnected } = useOpenThread();
  const { stop } = useOpenThreadActions();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const skills = useThreadSkills();
  const menuId = useId();
  const menu = useSkillMenu({ id: menuId, text: value, skills: isRecalled ? NO_SKILLS : skills, inputRef, onChange });
  const recall = useRecall({ isRecalled, onRecall });

  // On a touch screen this would bring up the keyboard, over the messages. A draft that was kept is gone on with at its end.
  useEffect(() => {
    const input = inputRef.current;
    if (input && window.matchMedia('(pointer: fine)').matches) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, []);

  // Asked for, with Edit: ready to go on where the message ends, on any screen.
  useEffect(() => {
    const input = inputRef.current;
    if (editedId !== undefined && input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }, [editedId]);

  const ready = skills.length === 0 ? t('messages.placeholder') : t('messages.placeholderWithSkills');
  const placeholder = isConnected ? ready : t('messages.connecting');

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While an input method is composing, Enter picks a word and Escape drops it.
    if (event.nativeEvent.isComposing || menu.handleKeyDown(event) || recall(event)) {
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
    if (event.key === 'Escape' && (status === 'sending' || status === 'working')) {
      event.preventDefault();
      stop();
    }
  };

  return (
    <>
      {menu.isOpen && <SkillMenu id={menuId} skills={menu.options} markedIndex={menu.markedIndex} onPick={menu.pick} />}
      <InputGroupTextarea
        ref={inputRef}
        name="message"
        aria-label={t('messages.label')}
        aria-invalid={isInvalid}
        aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(' ')}
        autoComplete="off"
        value={value}
        {...menu.inputProps}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="max-h-[min(15rem,35dvh)] min-h-12 px-3.5 pt-3"
      />
    </>
  );
}
