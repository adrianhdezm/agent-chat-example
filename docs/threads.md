# Threads

A thread is a conversation with one agent, which works in a folder of its own, `data/workspace/<thread id>/`. Agents never change each other's files.

**Deleting a thread deletes its files**, those you gave it too, and its [branches](projects.md#worktrees). To keep a file, copy it out of the folder first. The transcripts of Claude and Codex stay in [their folders](setup.md#folders).

## Agent and model

- You choose the agent before the first message, and the thread stays with it. It keeps the agent as it was then: changing the agent later is for new threads, but for its MCP servers.
- You can change the model, to another of the same harness, and the effort at any time. The next message runs with them, and the agent still knows what was said.

## Files

- A message can have up to 10 files, of at most 25 MB each.
- The agent can read them and cannot change them. To work on one, it copies it into its folder.
- Files are uploaded as you add them. One you never send stays in the thread, unseen, until the thread is deleted.

## Drafts

What you type and do not send is kept in the browser you typed it in, also after a reload. It does not reach the server, but for the files with it.

## Messages sent while the agent works

A message sent during a turn waits for its end. **Send now** gives it to the agent in the turn under way:

- The agent reads it once the tool it is using is done, or with the next tool it uses. If the turn ends first, the message starts the next one.
- That turn goes on with the model it started with, also when the message named another.

## Stop, rewind, edit and retry

- **Stop** ends the turn and the commands it started. What an earlier turn left running goes on.
- **Rewind** takes a message and everything after it out of the thread for good. The agent goes on as if it was never said.
- **Edit** does the same, and sends the new wording in its place.
- **Retry**, after a turn that failed or was cut off, sends the message that began it again.

**None of these undoes what the agent did to files.** What it changed stays as it is.

Rewinding to a message that was sent into a turn with **Send now** has the agent start without what was said before.

## What keeps running

- A thread's agent goes on when you close the page. Its process ends after 30 minutes without a turn, and the next message starts it again where it left off.
- A command left running in the background ends with that process. It also ends when you change the model or the effort, update the skills, rewind the thread, or change which MCP servers the agent has.
- When the server stops during a turn, the turn ends as interrupted. What the agent had written by then is kept.
- Cortex keeps what the agent gave each tool and whether it failed, not what the tool answered.
