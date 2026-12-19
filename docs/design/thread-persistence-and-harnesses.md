# Thread persistence and agent harnesses

**Status:** proposed, for review before the work starts.

Two changes that shape each other: threads that survive a browser refresh and a server restart, and a seam that runs a thread
on Claude or on Codex, and on more harnesses later.

## Goals

- A thread, its messages, its turns and its status survive a browser refresh and a server restart.
- The agent remembers the thread after a restart.
- A thread runs on Claude, through the Claude Agent SDK, or on Codex, through the Codex SDK, chosen before its first message.

Not goals: running agents anywhere but this machine, keeping a turn running across a restart, moving a thread to another
harness, accounts.

## Decisions

1. **The app stays local.** The agents run on this machine, in `data/workspace/`, and the server only listens on localhost.
2. **The harness layer is ours.** The [AI SDK harnesses](#references) are a reference for its shape: we take ideas, not code, and
   depend on none of their packages. Their Claude Code and Codex adapters also need a network sandbox, which a local app does
   not have.
3. **Drizzle on SQLite, with migrations**, after the [Drizzle guide](#references) this project's conventions come from.
4. **Codex runs through `@openai/codex-sdk`.**
5. **A thread's harness can be chosen until its first message, and is fixed from then on**, as are its instructions and tool
   policy. The agent starts with the first message, and Codex starts a new native thread, without what was said, when its
   instructions or tools change. The model may change between turns.
6. **The store is the record the client sees.** The harness's own transcript only gives the agent its memory: neither the Claude
   SDK nor the Codex SDK can read one back in a form the client could show.

## What is kept, and where

| State                                                    | Kept in                  | After a refresh | After a restart                                  |
| -------------------------------------------------------- | ------------------------ | --------------- | ------------------------------------------------ |
| Threads, messages, tool calls, turns, tokens, title      | SQLite                   | kept            | kept                                             |
| Whether the thread has news nobody has seen (`finished`) | SQLite, as two times     | kept            | kept                                             |
| The agent's memory of the thread                         | the harness's own store  | kept            | kept, reached through its resume state in SQLite |
| The turn under way                                       | `LiveThread`, in memory  | kept            | lost; it is marked `interrupted`                 |
| The reply so far, messages waiting for their turn        | `LiveThread`, in memory  | kept            | kept as messages, unless the server crashed      |
| Which thread is open                                     | the URL, `#/threads/:id` | kept            | kept                                             |

## The browser

The open thread is in the URL, so a refresh opens it again and subscribes to it. Everything else already comes from the
server: `subscribe` sends the messages, the turns, whether the agent works, its reply so far and the waiting messages.

## Storage

### Packages

| Package          | Version line | For                                      |
| ---------------- | ------------ | ---------------------------------------- |
| `drizzle-orm`    | 0.45         | queries, the migrator                    |
| `drizzle-zod`    | 0.8          | the row schemas, and the types from them |
| `better-sqlite3` | 13           | the SQLite driver                        |
| `drizzle-kit`    | 0.31 (dev)   | `db:generate`, `db:migrate`              |

`better-sqlite3` is built on install, so it goes in `allowBuilds`. Node's own `node:sqlite` would need no build, but
Drizzle's driver for it is only in its 1.0 release candidates; moving to it later changes `db/client.ts` and
`drizzle.config.ts`, nothing else.

### Where it lives

As in the Drizzle guide, in `apps/server`:

| File                                  | Holds                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `drizzle.config.ts`                   | `dialect: 'sqlite'`, the schema files, `db/migrations`, timestamp prefixes, `__migrations__` |
| `db/migrations/`                      | the generated migrations, committed                                                          |
| `src/db/client.ts`                    | `createDbClient(path)`: the connection, its pragmas, the Drizzle client                      |
| `src/db/schema.ts`                    | every table, for `drizzle(…, { schema })`                                                    |
| `src/db/schemas/<resource>.schema.ts` | a table, its zod inputs and the types inferred from them                                     |
| `src/daos/<resource>.dao.ts`          | one class per table, queries only                                                            |
| `src/models/dao.model.ts`             | the `Dao` contract                                                                           |

`storage/thread-store.ts` goes. The DAOs are the only code that imports Drizzle, besides the health probe's `select 1`; lint
enforces it as it does the SDK boundary.

### Tables

`threads`: `id`, `title`, `has_own_title`, `harness`, `created_at`, `updated_at`, `last_seen_at`, `last_finished_at`,
`active_turn_started_at`, and the thread's tokens: `input_tokens`, `cached_input_tokens`, `output_tokens`.

`thread_messages`: `id`, `thread_id`, `position`, `role`, `content`, `created_at`, unique on `(thread_id, position)`. The
position orders a thread's messages, as two can share a millisecond.

`thread_turns`: `id`, `thread_id`, `position`, `outcome`, `duration_ms`, the turn's tokens, `last_message_id`, `ended_at`.

`thread_tool_calls`, added after this design: `id`, `thread_id`, `position`, `tool_use_id`, `tool_name`, `native_tool_name`,
`tool_input` (JSON), `status`, `last_message_id`, `turns_before`, `started_at`. The last message and the number of turns that had
ended say where a call belongs among both. `tool_use_id` is not unique: Codex starts its ids again in each turn. What a tool
answered is not kept, as the harnesses' readers do not pass it on.

`thread_sessions`, with step 3: `thread_id`, `harness`, `resume_state` (JSON), `updated_at`. Apart from `threads`, so the resume state is
never in a row that goes to a client: it is for the server alone.

Messages, tool calls, turns and sessions are deleted with their thread (`on delete cascade`). Times are `integer` milliseconds, as the
guide has them, and become ISO strings where a row turns into the protocol's types.

### Client and migrations

- `createDbClient` opens the file and sets `journal_mode = WAL` and `foreign_keys = ON`: SQLite ignores `on delete cascade`
  without the second, on every connection.
- `DATABASE_URL` in `.env` is the file's path, from the repository root, as `WORKSPACE_DIR` is; `data/` is ignored by git.
  `server.ts` and `drizzle.config.ts` both resolve it from the root and throw when it is unset.
- `db:generate --name <name>` writes a migration and `db:migrate` applies one; there is no `db:push`. The first one is
  `init`.
- **`server.ts` applies the migrations at start**, with Drizzle's migrator, before it listens. A local app has one process and
  one database, and nobody should have to remember `db:migrate` after a pull.

### DAOs

- The `Dao` contract is the guide's. Its paged `list`, with filters and a sort, waits until the threads are too many to load
  at once: until then the thread DAO lists every thread, the most recently active first, and the sidebar searches them as now.
- DAOs are synchronous, unlike the guide's contract: better-sqlite3 and Drizzle's driver for it are, and `LiveThread` relies on
  each write being done before it handles the agent's next event. Async DAOs would need a queue per thread to keep that order,
  for nothing.
- What is a rule rather than a query leaves storage: a thread's title from its first message moves to `LiveThread`. Adding a
  turn inserts it, adds its tokens to the thread and clears the thread's turn under way, in one transaction, in `ThreadTurnDao`.

### A restart

- `working` is never saved: nothing works after a restart.
- `finished` is `last_finished_at` after `last_seen_at`, or `last_finished_at` set and `last_seen_at` not. Opening the
  thread sets `last_seen_at`.
- A turn sets `active_turn_started_at` when it starts and clears it when it ends. At start, before listening, the server ends
  each turn still marked with a new outcome, `interrupted`, and clears the mark. This also covers a crash, which no shutdown
  hook sees.
- A server that is stopped first saves the reply so far, then the waiting messages, which nobody answers. A crash loses them.

### Tests

- Each DAO has a suite against a throwaway SQLite, `:memory:`, migrated with Drizzle's migrator, one per suite. SQLite needs
  no container.
- The API and `LiveThread` tests use the same, so there is no in-memory store to keep beside the real one.
- The tests need `db/migrations/` to exist: they come after the first `db:generate`.

## Agent harnesses

### The seam

The shape borrows from the AI SDK's harness contract: the harness hands back an opaque resume state, and what only some
harnesses can do is an optional method. Unlike it, the harness names its sessions: a Claude session takes the SDK's own id, as
one named after its thread could clash with a transcript a failed resume left under that name.

```ts
/** Whatever the harness needs to continue a session: opaque to everyone else, kept on the server, and plain JSON. */
export interface ResumeState {
  readonly harness: HarnessId;
  readonly data: JsonValue;
}

/** Where its agents work is the harness's own setting, the same for every session. */
export interface AgentHarness {
  readonly id: HarnessId;
  start(options: { readonly resumeFrom?: ResumeState }): AgentSession;
}

export interface AgentSession {
  /** Everything the agent does, across turns, including turns it starts unasked. */
  readonly events: AsyncIterable<AgentEvent>;
  /** Starts a turn. */
  prompt(content: string): void;
  /** Ends the turn as `stopped`; the session stays and knows what was said. */
  interrupt(): Promise<void>;
  close(): void;
}
```

Where it differs from the AI SDK's contract, and why:

- **Events come for the whole session, not per turn.** Claude starts a turn unasked when a command it left running ends.
- **The resume state comes as an event as soon as there is one**, not from a `detach()` at the end: a crash skips any
  shutdown hook. `LiveThread` saves it at once.
- **No sandbox, no approvals, no turn suspended across a restart.** Both harnesses run without asking, on this machine.

### Events

`AgentEvent` gains and changes:

- `session_resumable { state }`: the state to save, when the harness first knows it.
- `tool_started` names the tool by its common name where there is one, with the harness's own beside it:
  `{ toolUseId, toolName, nativeToolName, toolInput }`. The input keeps the harness's own shape. The client's `helpers/tool-call.helper.ts`
  reads the common name and falls back to the native one.
- Files a harness changes with no tool of its own, as Codex does, come as a tool too: `fileChange`, started and finished like any
  other, with an input every harness shares, `{ changes: [{ path, kind }] }`. The AI SDK shows them the same way, as a tool part
  with no tool behind it; a `file_changed` event of their own would have needed its own place in the client, for nothing.

| Common name  | Claude      | Codex                        |
| ------------ | ----------- | ---------------------------- |
| `bash`       | `Bash`      | `command_execution`          |
| `read`       | `Read`      | (through `bash`)             |
| `write`      | `Write`     | (through `fileChange`)       |
| `edit`       | `Edit`      | (through `fileChange`)       |
| `glob`       | `Glob`      |                              |
| `grep`       | `Grep`      |                              |
| `webSearch`  | `WebSearch` | `web_search`                 |
| `fileChange` |             | `file_change`                |
| (native)     | `WebFetch`  | `mcp_tool_call`, `todo_list` |

### A session in `LiveThread`

- The first message starts it: `start({ resumeFrom })`, with the thread's saved state if it is of this harness.
- `session_resumable` is saved to `thread_sessions` when it comes.
- A session idle for 30 minutes is closed; the next message resumes it. Closing it ends what it left running in the background.
- A harness that cannot continue the saved session starts a new one and says `session_reset`. The saved state is deleted, the
  clients get an `agent_reset` with what happened, and the turn goes on.
- Deleting the thread closes its session and deletes its state with it.
- Messages sent during a turn wait in `LiveThread`, as now, for every harness. A `submitUserMessage` for runtimes that take one
  mid-turn comes when something uses it.

### Claude

As now, plus resuming:

- The SDK's `init` message carries the `session_id`; the adapter sends it as `session_resumable`, with the tokens so far. The SDK
  gives a running total with each turn, and a resumed session goes on with the total of the one before, so it is sent again as each
  turn ends.
- `resumeFrom` becomes the SDK's `resume` option, once `getSessionInfo` has found its transcript. Resuming a session the SDK does
  not have fails the turn, and the message with it, so the adapter asks first and starts a new session when it is gone.
- Its transcripts are in `data/claude/`, unless `.env` names another folder as `CLAUDE_CONFIG_DIR`. The SDK has no option for it
  and `getSessionInfo` reads the server's own environment, so the adapter sets it there.

### Codex

Through `@openai/codex-sdk` (0.178 when this was written):

- One `Codex` for the server. A session is a Codex thread: `startThread(options)`, or `resumeThread(id, options)` with the
  saved id.
- `prompt` runs one turn, `thread.runStreamed(content, { signal })`; `interrupt` aborts the signal, and the turn ends as
  `stopped`. Each turn is its own `codex exec` process, so a session between turns costs nothing. The process of a turn ends a
  moment after its last event, and the next turn waits for that, so a stop can come before its turn has begun. One that comes
  before the process has given its first event waits for it: the SDK does not handle the error of a process that ends while it
  is given a long message, which would end the server.
- `thread.started` carries the thread id: `session_resumable`. `codex exec resume` with a thread Codex no longer has fails with
  `no rollout found for thread id`, before it does anything. The adapter then sends the message to a new thread, and a
  `thread.started` with another id than the one resumed says `session_reset`.
- `item.started` and `item.completed` give the tool events, `agent_message` the reply, `turn.completed` the tokens:
  `input_tokens`, `cached_input_tokens` and `output_tokens` are ours, but for the whole thread so far. The total goes in the
  resume state, so that a turn's own can be told after a restart too.
- No message during a turn, and no turn unasked.
- Its options: `workingDirectory` is `data/workspace/` or `WORKSPACE_DIR`, `skipGitRepoCheck` as it may be no repository, `approvalPolicy: 'never'` as
  nobody can answer, `sandboxMode: 'workspace-write'`: Codex writes only there and in the temporary folders, and its commands are offline, and
  `webSearchMode: 'live'`.
- Its `CODEX_HOME` is `data/codex/`, unless `.env` names another, so that the machine's own settings, MCP servers, hooks and `AGENTS.md` stay out of the
  threads, as `settingSources: []` does for Claude. Its `config` turns off what that does not cover: the connectors and
  plugins of a ChatGPT account, and the skills in `~/.agents`.
- Credentials: `CODEX_API_KEY` or `OPENAI_API_KEY`, or a `codex login` with that `CODEX_HOME`. `codex exec` reads no `OPENAI_API_KEY`, so
  the server passes either key to the SDK's `apiKey`, which gives it on as `CODEX_API_KEY`.

What Codex's source and runs of the real binary settled, for `codex exec` 0.178:

- `turn.completed`'s tokens are the thread's so far, not the turn's own. A turn that is stopped or fails gives none: the next
  one that completes counts them.
- An `agent_message` comes only whole, on `item.completed`: a Codex reply is shown at once, not as it is written.
  `runStreamed` streams events, not text: nothing came in the 10 seconds Codex took to write a reply of 400 words, nor was
  there an `item.updated`, which the reader passes over.
- The app's instructions go in Codex's `developer_instructions`, through the SDK's `config`.

#### Tried and left: `codex app-server`

`codex app-server`, a long-running process spoken to in JSON-RPC, does give a reply as it is written. A prototype of the harness
over it worked with the real binary, in [#28](https://github.com/adrianhdezm/agent-chat-example/pull/28), and needed no change in
the client. We stay with the SDK: live tool calls are enough, and the app-server is experimental and would leave us a client of our
own to keep up.

What it would take, as 0.178 behaved, if replies have to be shown as they are written:

- It reads no API key from its environment. The key goes in `account/login/start`, and
  `cli_auth_credentials_store="ephemeral"` keeps it off the disk.
- A turn can be interrupted only once `turn/started` came. Asked before, Codex refuses, and the turn goes on.
- An interrupt does not end the commands the turn runs. `thread/backgroundTerminals/*` does, which needs `experimentalApi`.
- A command outlives an app-server that is killed rather than closed.
- `thread/tokenUsage/updated` comes after each step, so a stopped turn has the tokens of the steps it finished.
- It can go on with a thread the SDK started, and the SDK with one of its own: the resume state is the same.

Look first at whether a newer SDK gives partial replies, as that would be a small change to the reader.

### Agents over the harnesses

Added after this design: what a thread is with is an agent, a row in `agents` with a name, a harness, a model and instructions.
Where the next section says harness, what is chosen is now an agent, by its id, and the harness comes with it.

- Two agents are built in, plain Claude and plain Codex, added by the migration under fixed ids.
- A thread copies its agent into its own row with its first message: `agent_id`, `agent_name`, `harness`, `model` and
  `instructions`. A change to the agent does not reach a thread that has begun.
- Deleting the agent puts its threads with the built-in agent of the harness each runs on, once a turn under way has ended; until
  then the clients see the agent that is on it. They
  start a new session, without what was said before: a resumed one was seen to stay the agent it began with, on both harnesses.
  The clients get an `agent_reset` with the next message.
- `AgentRegistry` is to agents what `LiveThreadRegistry` is to threads: every change goes through it, and it has the WebSocket
  server send `agents_changed` to every client, which reads the list again.
- MCP servers and skills for an agent come later, in tables of their own.

### Choosing the harness

A thread starts on the default harness, which can be changed until its first message is sent.

- **The default**: `DEFAULT_HARNESS` in `.env`, else the first harness with credentials. The server starts when at least one
  has them.
- **The client learns them** from `GET /api/harnesses`, each time it connects: each harness, whether the server has its
  credentials, and which is the default. One without credentials shows, disabled. The names are the client's.
- **A new thread is on the default**, and `harness` is in the protocol's `Thread`.
- **While the thread has no message**, a selector beside the message box shows its harness and changes it. The choice stays in
  the open thread's state; nothing is sent until the message is.
- **The first message carries the choice**: `{ type: 'send', threadId, content, harness }`. The server saves the harness with the
  message, before the agent starts. Once the thread has a message, a `send` whose `harness` is not the thread's is refused with
  `command_rejected`: a second tab that still showed the selector cannot run a message on a harness nobody picked.
- **From the first message on**, a label shows the harness in place of the selector. The sidebar shows no harness, so that its
  rows keep their room for titles.

The choice goes with the first message, not in its own request, so that saving it and starting the agent are one step: a
request of its own would race the first `send`, and need a rule for a thread that already has a message.

- Only `services/<harness>-agent.service.ts` and `helpers/<harness>-*.helper.ts` import a harness's SDK.

## Order of work

Each step is a pull request that leaves the app working.

1. The open thread in the URL.
2. Drizzle and SQLite: the tables, the DAOs, migrations at start, `last_seen_at`, `active_turn_started_at` and `interrupted`.
3. `AgentHarness` and `AgentSession` in place of `Agent`, resume state, idle sessions closed; Claude only.
4. Common tool names, and `fileChange`, in the protocol and the client.
5. Codex, and choosing the harness.

`coding-conventions.md` changes with each, as its rules do.

## References

Read for this design; nothing is copied from them.

- AI SDK harnesses: [overview](https://ai-sdk.dev/docs/ai-sdk-harnesses/overview),
  [HarnessAgent](https://ai-sdk.dev/docs/ai-sdk-harnesses/harness-agent), [tools](https://ai-sdk.dev/docs/ai-sdk-harnesses/tools),
  [skills](https://ai-sdk.dev/docs/ai-sdk-harnesses/skills), [adapters](https://ai-sdk.dev/docs/ai-sdk-harnesses/harness-adapters),
  and their [Claude Code](https://ai-sdk.dev/providers/ai-sdk-harnesses/claude-code) and
  [Codex](https://ai-sdk.dev/providers/ai-sdk-harnesses/codex) adapters.
- [Drizzle](https://github.com/adrianhdezm/agent-skills/blob/main/plugins/dev-setup/skills/consult-stack-knowledge/references/technologies/drizzle.md),
  [Express + Drizzle](https://github.com/adrianhdezm/agent-skills/blob/main/plugins/dev-setup/skills/consult-stack-knowledge/references/integrations/express-drizzle.md)
  and, for SQLite, [Drizzle + D1](https://github.com/adrianhdezm/agent-skills/blob/main/plugins/dev-setup/skills/consult-stack-knowledge/references/integrations/drizzle-d1.md).
- [`@openai/codex-sdk`](https://www.npmjs.com/package/@openai/codex-sdk) and the
  [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview).
