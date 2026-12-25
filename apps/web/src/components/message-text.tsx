import { Markdown } from '~/components/markdown';
import { CodeBlockCopyButton } from '~/components/ui/code-block';
import { Message, MessageContent, MessageFooter } from '~/components/ui/message';
import { UserMessage } from '~/components/user-message';
import { t } from '~/i18n/i18n';
import type { SpokenMessage } from '~/state/open-thread/open-thread.reducer';

interface MessageTextProps {
  readonly message: SpokenMessage;
  /** Who a reply is from, for a screen reader. */
  readonly agentName: string;
  /** Whether it is the last thing the agent said in its turn: its answer, rather than a word between two steps. */
  readonly isTurnOver: boolean;
  /** What the turn took, shown under its answer. */
  readonly turnStats?: string | undefined;
}

/**
 * What someone said: the user's words in a `UserMessage`; the agent's as markdown, as it is written, with a copy button and what the
 * turn took under its answer.
 */
export function MessageText({ message, agentName, isTurnOver, turnStats }: MessageTextProps) {
  if (message.role === 'user') {
    // Keyed, so that an edit under way does not go on in another message that takes this one's row once the thread is rewound.
    return <UserMessage key={message.id} message={message} />;
  }

  return (
    <Message>
      <MessageContent className="gap-1">
        <span className="sr-only">{agentName}: </span>
        <Markdown text={message.content} />
        {isTurnOver && (
          <MessageFooter className="-ml-1.5 gap-2 px-0">
            <CodeBlockCopyButton value={message.content} aria-label={t('common.copyMessage')} />
            {turnStats !== undefined && <span className="font-normal tabular-nums">{turnStats}</span>}
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
}
