# The server by domain

**Status:** built, in four steps. `server-concepts.md` then renames what is in the domains, `server.ts` to `main.ts` among it, and
replaces rule 1.

`apps/server/src` had a folder for each technical role: `controllers/`, `services/`, `actors/`, `daos/`, `models/`, `helpers/`.
This is the plan to give it a folder for each thing the app is about instead, in steps that each leave the app working.

## Goals

- What a change is about says where it is made. A new field on an agent touches five folders today, and one after this.
- What a domain keeps to itself is written down and held by lint. Today anything can import anything of the same role.
- The domains depend on each other one way. `thread` and `agent` depend on each other today.

Not goals: a change to the protocol, the web client, the tables or what a machine does; a split of `ThreadService`; packages of
their own for the domains.

## The domains

| Folder      | Is                                                                                           | May import                     |
| ----------- | -------------------------------------------------------------------------------------------- | ------------------------------ |
| `agent/`    | who a thread can be with: a name, a harness, a model, instructions                           | `platform`                     |
| `harness/`  | what runs an agent: the contract, the actor of one session, Claude and Codex                 | `platform`                     |
| `thread/`   | a thread: what is saved of it, what is live of it, and the folder it works in                | `agent`, `harness`, `platform` |
| `platform/` | what they all stand on and which knows none of them: HTTP, the socket, the database, the log | nothing here                   |

```mermaid
flowchart TD
  server[server.ts] --> thread & agent & harness & platform
  thread --> agent & harness & platform
  agent --> platform
  harness --> platform
```

Any of them may import `@cortex/protocol`. `server.ts` is the only file that knows all four: it builds each and connects them.

The thread registry is not a domain. It is the set of live threads, so it is in `thread/`. So is the workspace, as only a thread
opens or removes a folder in it.

## The rules

1. **Each domain has an `index.ts`, and another domain imports only that.** What it does not export is private: the DAOs, the
   schemas, the machines' actions. `platform/` has no `index.ts`, as its parts have nothing to do with each other: a domain imports
   the file it needs.
2. **`platform/` imports no domain.** Where it needs something of one, `server.ts` passes it in.
3. **A domain's parts are in its folder, whatever their role.** A subfolder is for a group that is read together, such as
   `harness/codex/`, and never for a role.
4. **A type is in the file that defines what it is about.** There is no folder or suffix for types.
5. **What one domain uses is in that domain, however general it looks.** It moves to `platform/` once a second one needs it.

## The layout

```
src/
  server.ts                      builds the domains and connects them
  config.ts

  agent/
    index.ts
    create-agent-service.ts
    agent.routes.ts
    agent.service.ts
    agent.dao.ts
    agent.schema.ts
    agent-row.ts                 a row as the protocol sends it
    emitter.ts

  harness/
    index.ts
    harness.ts                   the contract: Harness, HarnessSession, HarnessEvent, AgentProfile
    harness.actor.ts
    harness.routes.ts
    choose-harnesses.ts          which can run, from their credentials
    harness-runner.ts            the machine of a session, and the wait for the processes that end
    command-variables.ts  credentials.ts  token-usage.ts
    async-queue.ts  pending-work.ts
    claude/                      claude-harness.service.ts  claude-message.ts  claude-options.ts
    codex/                       codex-harness.service.ts  codex-event.ts  codex-options.ts  shell-command.ts

  thread/
    index.ts
    start-threads.ts             builds the service, the machines and the registry
    thread.routes.ts             the way in over HTTP
    thread.commands.ts           the way in over the socket
    thread.service.ts
    thread.actor.ts
    thread-registry.actor.ts
    live-thread.ts               what a live thread holds and hears
    workspace.service.ts
    agent-profile.ts             what a thread's agent is told
    thread-choice.ts  thread-history.ts  thread-row.ts  thread-status.ts
    storage/                     the five DAOs and their five schemas

  platform/
    logger.ts  machine-types.ts  folder.ts
    errors/                      conflict-error.ts  not-found-error.ts
    http/                        app.ts  health.routes.ts  local-request.ts  close-server.ts  the three middlewares
    socket/                      socket-server.ts  connections.ts
    database/                    client.ts  dao.ts
```

## What becomes of each role

| Today          | Becomes                                                                        |
| -------------- | ------------------------------------------------------------------------------ |
| controller     | `<domain>.routes.ts`: the handlers, and the function that adds them to the app |
| command        | `thread.commands.ts`, beside the routes: the two ways into a thread            |
| service, actor | the same, with the same suffix, in the domain                                  |
| DAO, schema    | the same, with the same suffix, private to the domain                          |
| model          | gone: each type moves by rule 4                                                |
| helper         | gone: each file is named for what it does, without a suffix                    |
| `AppContext`   | gone: each routes or commands file is given what it uses                       |

The suffixes that stay are those that a lint rule or a reader needs: `.service`, `.actor`, `.dao`, `.schema`, `.routes`,
`.commands`.

`models/` goes like this: `ThreadContext`, `ThreadEvent` and `Pending` to `live-thread.ts`, as `thread.actor.ts` is long already, `ThreadDaos` to `thread.service.ts`,
`Workspace` to `workspace.service.ts`, the error classes to `platform/errors/`. `ThreadRuntime` is used by nothing and is deleted.

## Where the domains meet

### An agent is deleted

`ThreadService` reads `AgentDao`, and `AgentService` calls `ThreadService.moveToBuiltIn` before it deletes an agent. Each needs
the other.

After this, `agent` knows nothing of threads. `AgentService` takes a `beforeDelete` in its constructor, which `server.ts` connects:

```ts
const agentService = new AgentService(agentDao, {
  beforeDelete: (agentId) => {
    threadService.moveToBuiltIn(agentId);
  }
});
```

- It runs before the row is deleted, as the call does now, so no thread is left with an agent that is gone. If it throws, nothing
  is deleted.
- It is a constructor argument and not a listener, so that it cannot be forgotten.
- It reads `threadService` only when called, as `() => threadRegistry` is read now.

`ThreadService` takes `AgentService` in place of `AgentDao`, and asks it for one agent by id. It gets the protocol's `Agent`, which
has all that a thread copies, so `AgentRow` stays private. `toThreadAgentColumns` moves to `thread/`, as those are its columns.

### The socket

`socket-server.ts` knows the thread commands, the registry and `AgentService`. In `platform/` it may know none, so it keeps what any
socket needs: who may connect, the heartbeat, reading a frame into a `ClientCommand`, an id for each connection, and turning what is
thrown into a `command_rejected`.

- Which thread a client follows, and what it leaves when it goes, moves to `thread.commands.ts`. The socket server is given what to
  call for a command and for a connection that closed.
- It offers a way to send to every client. `server.ts` connects the registry's `threads_changed` and `AgentService`'s
  `onAgentsChange` to it.
- The text for a thread that is gone moves to `thread.commands.ts` too, which throws with it.

### The routes

`app.ts` imports each handler and lists every route. It becomes given the functions that add them, one from each domain:

```ts
export function addAgentRoutes(app: Express, agentService: AgentService): void {
  app.get('/api/agents', listAgents(agentService));
  // …
}
```

There are still no routers. The handlers get what they use as an argument, so `app.locals.context` and `express.d.ts` go. What is
lost is one file that lists every route.

### The database

`db/schema.ts` imports every table to give them to Drizzle, which `platform/` may not. Drizzle needs them there only for
`db.query`, which nothing uses, so `createDbClient` stops taking a schema and `schema.ts` goes. `drizzle.config.ts` finds the tables
by their suffix, `./src/**/*.schema.ts`.

`thread.schema.ts` takes `BUILT_IN_AGENT_ID` for a column's default. By rule 1 it imports that from `agent/index.ts`, which makes
`drizzle-kit` load the rest of `agent/` with it. `db:generate` still runs with that, so rule 1 has no
exception.

### Starting the threads

`server.ts` and `tests/utils/thread-services.ts` each build the service, the machines and the registry, in the same order.
`thread/index.ts` exports one function that does it, `startThreads`, which gives back the service, the registry, the commands and a
`close()`.
Both call it, so that the circle between `ThreadService` and the registry is inside `thread/`, where it does no harm.

## What lint holds

All in `apps/server/eslint.config.js`, with the `no-restricted-imports` it uses now:

- From outside a domain, only its `index.ts`. This and the next use typescript-eslint's copy of the rule, so that they add to the others. `server.ts` is held to this too; tests are not, as they test the parts.
- `agent/` and `harness/` import no other domain, and `platform/` imports none.
- The Claude SDK only in `harness/claude/`, and Codex's packages only in `harness/codex/`. This replaces the lists of files.
- Drizzle and SQLite only in `*.dao.ts`, `*.schema.ts` and `platform/database/`, and in the health probe.
- `*.routes.ts` and `*.commands.ts` import no DAO and no schema, as controllers and commands do not today.
- A service is imported as a type, except by the file of its own domain that builds it and by the `index.ts`. So `agent/` exports
  `createAgentService`, and its class only as a type.

## The steps

Each is one pull request. Every one passes `typecheck`, `lint`, `test`, `test:e2e` and `format:check`, and updates
`coding-conventions.md` with the rules it changes.

### 1. `refactor(server): a folder for each domain`

- Every file moves to its place in the layout and takes its new name. `models/` and `helpers/` go.
- `tests/` mirrors the new folders. `tests/api/` and `tests/utils/` stay.
- The paths change in `eslint.config.js`, `drizzle.config.ts`, the migrations folder in `client.ts`, and `README.md`. The README
  also links to `models/instructions.model.ts`, which is gone already; it gets the right file.

No logic changes. `AppContext`, `express.d.ts` and `db/schema.ts` stay for now, in `platform/`, and break rule 2 until step 3.

Done when none of the role folders is left, and `db:generate` finds nothing to change.

### 2. `refactor(server): agents know nothing of threads`

- `AgentService` gets `beforeDelete`, and `ThreadService` takes `AgentService`.
- `ThreadDaos` loses `agentDao`.

Guarded by `agent.api.test.ts` and `thread.service.test.ts`. A new test holds that nothing is deleted when `beforeDelete` throws.

Done when nothing in `agent/` imports from `thread/`.

### 3. `refactor(server): a platform that knows no domain`

- The routes, the socket server and the database client change as described. `AppContext`, `express.d.ts` and `schema.ts` go.
- Lint holds that `platform/` imports no domain.

Guarded by the API tests and the end-to-end tests, whose assertions do not change.

Done when `platform/` imports no domain.

### 4. `refactor(server): a door for each domain`

- Each domain gets its `index.ts`, and lint gets the rest of the rules above.
- `chooseHarnesses` moves out of `server.ts`, and `startThreads` is written.

Guarded by the same tests as step 3.

Done when lint fails on an import of `thread/storage/` from `agent/`.

## Conventions that change

- **"The server's folders"** is rewritten around the domains and the five rules.
- **"Building blocks"** loses the rows for context, helper and model, and its paths change. That controllers reach their
  dependencies through `req.app.locals.context` goes with it.
- **"Handlers mount directly on the app"** stays, through each domain's function.
- **That `AgentService` depends on `ThreadService`** is turned around.
- **What is said of machines, services and what XState does** stays as it is.

These sections of `coding-conventions.md` come in part from the house docs, which organize by role. The new rules go under
"This project" and "Departures", so that they are kept when the rest is assembled again.

## Open decisions

- **Whether the web client follows.** `apps/web/src` is by role too. It is suggested to wait until the server has lived with this.
- **Where agents that talk to each other would go.** If an agent gets a running state of its own, its actor belongs in `agent/`. What
  passes between two threads would be a domain of its own. Nothing here has to be decided for that now.
