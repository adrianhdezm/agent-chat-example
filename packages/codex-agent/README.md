# @cortex/codex-agent

Runs [Codex](https://www.npmjs.com/package/@openai/codex) through `codex app-server`, its JSON-RPC protocol on stdio, with an API in
the shape of the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview)'s `query()`. Unlike `@openai/codex-sdk`,
which runs `codex exec` once for each message, it keeps one process for the session, so replies stream as they are written and a
turn can be stopped without ending the process.

```ts
import { query } from '@cortex/codex-agent';

const running = query({
  prompt: messages, // AsyncIterable<string | UserInput[]>: each one starts a turn, or goes into the one under way
  options: {
    cwd,
    model: 'gpt-6.1-sol',
    apiKey,
    gateway: { baseUrl: 'http://localhost:9000/openai/v1', name: 'Local proxy' }, // without one, OpenAI
    permissions: { privatePaths: ['/app/.env'] }, // writes in cwd and the temporary folders, no network
    developerInstructions: 'Be brief.',
    resume: threadId,
    startNewIfResumeFails: ['threadNotFound']
  }
});
for await (const event of running) {
  // `query/started` with the thread, then the app server's notifications as they are:
  // `item/agentMessage/delta`, `item/completed`, `thread/tokenUsage/updated`, `turn/completed`, …
}
await running.interrupt(); // ends the turn under way as `interrupted`, with its commands; the thread goes on
await running.close(); // ends the process, and settles once it has; Codex keeps the thread for `resume`
```

| Claude Agent SDK             | Here                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `query({ prompt, options })` | `query({ prompt, options })`, one `codex app-server` for the query            |
| `includePartialMessages`     | always: `item/agentMessage/delta`                                             |
| `interrupt()`                | `interrupt()`, through `turn/interrupt`, and it ends the turn's commands      |
| `resume`                     | `resume`, through `thread/resume`; `startNewIfResumeFails` for a thread lost  |
| `resumeSessionAt`, forked    | `resumeSessionAt`, a turn's id: a fork that ends there, through `thread/fork` |
| `close()`                    | `close()`, which settles once the process has ended                           |
| `SDKMessage`                 | `CodexEvent`: the app server's own notifications, typed as it generates them  |

**A thread that cannot be resumed** says why, as a `ResumeFailure`: `threadNotFound`, `turnNotFound` for the turn to go on from,
`providerChanged` or `providerGone`. Codex answers all of them with the same error code, so `resumeFailureOf()` reads its words; `tests/real-codex.test.ts` runs the installed
Codex, with no key and no network, to keep them true. The query names the provider each time: without that Codex resumes a thread on the provider it
was made with, whatever the configuration names now.

**`interrupt()` can come at any time.** Codex refuses to interrupt a turn before its `turn/started`, also once its `turn/start` was
answered. So the turn of a message that was given and has not begun is ended as soon as it does, and `interrupt()` settles then. With
no turn to end it does nothing: it never reaches a message that is given later. `prompt` is read as its messages come, so that the
query knows of those that wait.

**A message that comes during a turn is for that turn**, as with the Claude Agent SDK: it is given with `turn/steer`, and Codex reads
it at once. It leaves the reply it is writing, which never completes, and lets the command it waits for run on, whose `item/completed`
then comes after the turn's. A message the turn does not take, as it ended meanwhile, starts a turn of its own. To have each message
start one, give it once the turn before has ended.

**The query ends once its process has**, and so does `close()`: until then Codex can still write to its home and to the folder it
works in. One that does not end when asked to is killed after five seconds.

**A gateway needs a key.** Without one Codex would send it the login saved in `CODEX_HOME`, so `query()` throws. `hasCredentials(home,
{ apiKey, gateway })` says beforehand whether there is a key or a login that will do.

**`checkSavedLogin()` tries the login saved in `CODEX_HOME`**, without a turn: it reads how much of the plan is used, and answers
`accepted`, `refused`, or `unknown` when OpenAI could not be asked. Codex has one error code for all of it, so its words are read:
after an update, see that `tests/real-codex.test.ts` still passes.

**`permissions` is a profile of Codex's own sandbox.** After an update Codex can ignore a setting without a word, so
`tests/permissions.test.ts` tries it with the installed one.

The app server's types are generated from the installed `@openai/codex` into the git-ignored `src/generated/`, by `pnpm generate`,
which `pnpm install` and `pnpm typecheck` run. `@cortex/codex-agent/fake-codex` is a fake `codex app-server` for tests: pass its path
as `codexPath`.

Codex leaves the commands of an interrupted turn running. `interrupt()` ends them one by one, with
`thread/backgroundTerminals/terminate`, which is experimental: the types are generated with the experimental ones, and the client asks
for them. It spares what an earlier turn left running, and gives the errors of those it could not end. Such a command's
`item/completed` still comes, after its turn's `turn/completed` and with that turn's id.

Not yet: approvals (the app server's requests are refused, and `approvalPolicy` is `never` unless set), and rewinding a thread in place
(`thread/revert`): `resumeSessionAt` goes on in a fork instead.
