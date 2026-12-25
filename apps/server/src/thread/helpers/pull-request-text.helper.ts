/** What a pull request says when its agent proposed nothing: what its one commit says, or a list of them. `messages` has the first one first. */
export function pullRequestText(messages: readonly string[]): { readonly title: string; readonly body: string } {
  const [first = '', ...later] = messages.map((message) => message.trim());
  const subjectOf = (message: string): string => message.split('\n', 1)[0] ?? '';
  const title = subjectOf(first);
  if (later.length === 0) {
    return { title, body: first.slice(title.length).trim() };
  }
  return { title, body: [first, ...later].map((message) => `- ${subjectOf(message)}`).join('\n') };
}
