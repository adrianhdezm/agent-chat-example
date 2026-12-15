import type { SpokenMessage } from '~/lib/conversation';
import { cn } from '~/lib/utils';

/** What someone said, as plain text in a bubble: the user's on the right, the agent's on the left. */
export function ThreadMessage({ message }: { readonly message: SpokenMessage }) {
  const isUser = message.role === 'user';
  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <p
        className={cn(
          'max-w-[80%] rounded-lg px-4 py-2 wrap-anywhere whitespace-pre-wrap',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted'
        )}
      >
        <span className="sr-only">{isUser ? 'You: ' : 'Claude: '}</span>
        {message.content}
      </p>
    </div>
  );
}
